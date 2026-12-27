#include "BuildingModels.h"

#include "PovBridges.h"
#include "ecs/BuildingGeometry.h"
#include "ecs/Walls.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstring>
#include <fstream>
#include <limits>
#include <utility>

namespace Rendering::building_models
{
  namespace
  {
    constexpr std::uint32_t signature = 0x31564f50; // POV1, little endian.
    constexpr std::uint32_t maxEntries = 512;
    constexpr std::uint32_t maxTriangles = 32768;
    constexpr std::uint32_t maxPixels = 8 * 1024 * 1024;

    // Читает ограниченный блок одного здания без выравнивания по адресу файла.
    class Block
    {
    public:
      explicit Block(std::size_t size) : m_bytes(size) {}

      bool read(std::istream& input)
      {
        return static_cast<bool>(input.read(m_bytes.data(), static_cast<std::streamsize>(m_bytes.size())));
      }

      bool take(void* dest, std::size_t size)
      {
        if (size > m_bytes.size() - m_cursor) return false;
        std::memcpy(dest, m_bytes.data() + m_cursor, size);
        m_cursor += size;
        return true;
      }

    private:
      std::vector<char> m_bytes;
      std::size_t m_cursor = 0;
    };

    Point orientWall(Point p, int piece)
    {
      if (piece == ECS::Walls::kAlongX) return {p.y, -p.x, p.z};
      if (piece == ECS::Walls::kAcross) return {p.y + p.x * 0.707107f, -p.y + p.x * 0.707107f, p.z};
      if (piece == ECS::Walls::kDown) return {p.y + p.x * 0.707107f, p.y - p.x * 0.707107f, p.z};
      return p;
    }

    // Каталог подогнан под изометрические кадры. Совмещаем середины секций
    // с сеткой до поворота, сохраняя толщину стены между столбами.
    bool fitBarrier(Model& mesh, int id, int piece)
    {
      // Край кладки определяем по основанию, чтобы нависающий карниз
      // городской стены не укорачивал её секции и угловые столбы.
      constexpr float limit = std::numeric_limits<float>::max();
      Point low{limit, limit, 0}, high{-limit, -limit, 0};
      for (const auto& face : mesh.m_faces)
      {
        for (const auto& vertex : face.m_corner)
        {
          const auto& p = vertex.m_point;
          if (p.z > 0) continue;
          low.x = std::min(low.x, p.x);
          low.y = std::min(low.y, p.y);
          high.x = std::max(high.x, p.x);
          high.y = std::max(high.y, p.y);
        }
      }
      if (high.x - low.x < 0.0001f || high.y - low.y < 0.0001f) return false;
      const auto middle = (low + high) * 0.5f;
      const auto area = ECS::Buildings::FootprintOf(id);
      const bool isGate = ECS::Walls::IsGate(id);
      // Небольшой нахлёст закрывает стыки при растеризации отдельных моделей.
      constexpr float overlap = 0.02f;
      const float scaleX = isGate || piece == ECS::Walls::kPost ?
        (area.x.high - area.x.low + 1 + overlap) / (high.x - low.x) : 1.0f;
      const float scaleY = (area.y.high - area.y.low + 1 + overlap) / (high.y - low.y);
      for (auto& face : mesh.m_faces)
      {
        for (auto& vertex : face.m_corner)
        {
          auto& p = vertex.m_point;
          p.x = (p.x - middle.x) * scaleX;
          p.y = (p.y - middle.y) * scaleY;
          if (!isGate) p = orientWall(p, piece);
        }
      }
      return true;
    }

    // Модели подогнаны под разные изометрические кадры. Привязываем к сетке
    // сам настил (самую большую горизонтальную грань), а не выступы устоев.
    bool fitBridge(Model& mesh, int id)
    {
      const bool isAlongX = pov_bridges::isAlongX(id);
      float area = 0, top = 0, halfLength = 0, halfWidth = 0;
      for (const auto& face : mesh.m_faces)
      {
        const auto& a = face.m_corner[0].m_point;
        const auto& b = face.m_corner[1].m_point;
        const auto& c = face.m_corner[2].m_point;
        if (a.z != b.z || a.z != c.z || a.z <= 0) continue;
        const float size = std::abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y));
        if (size < area || (size == area && a.z <= top)) continue;
        area = size;
        top = a.z;
        const float x = std::max({std::abs(a.x), std::abs(b.x), std::abs(c.x)});
        const float y = std::max({std::abs(a.y), std::abs(b.y), std::abs(c.y)});
        halfLength = isAlongX ? x : y;
        halfWidth = isAlongX ? y : x;
      }
      if (area <= 0 || halfLength <= 0 || halfWidth <= 0) return false;
      for (auto& face : mesh.m_faces)
      {
        for (auto& vertex : face.m_corner)
        {
          auto& p = vertex.m_point;
          auto& along = isAlongX ? p.x : p.y;
          auto& across = isAlongX ? p.y : p.x;
          along = std::clamp(along / halfLength, -1.0f, 1.0f) * pov_bridges::halfLength;
          across *= pov_bridges::halfWidth / halfWidth;
          const float deck = pov_bridges::height(id, along);
          // Основание остаётся на земле, парапеты сохраняют высоту над въездом.
          p.z = p.z < top ? p.z * (deck / top) : deck + (p.z - top);
        }
      }
      return true;
    }

    bool decode(Block& block, std::uint32_t size, int id, int piece, Model& mesh)
    {
      static_assert(sizeof(float) == 4);
      std::uint32_t count, pixels;
      if (!block.take(&count, 4) || !block.take(&pixels, 4) || !count || count > maxTriangles ||
          !pixels || pixels > maxPixels || 8 + count * 44 + pixels * 4 != size) return false;
      mesh.m_faces.reserve(count);
      mesh.m_texels.resize(pixels);
      std::uint32_t offset = 0;
      for (std::uint32_t i = 0; i < count; ++i)
      {
        float values[10];
        std::uint16_t w, h;
        if (!block.take(values, sizeof(values)) || !block.take(&w, 2) || !block.take(&h, 2)) return false;
        const bool isSmoke = (h & 0x8000) != 0;
        h &= 0x7fff;
        if (!w || !h || w > 2048 || h > 2048 || values[9] < 0 || values[9] > 1) return false;
        for (float v : values) if (!std::isfinite(v) || std::abs(v) > 24) return false;
        const std::uint32_t area = w * h;
        if (area > pixels - offset || !block.take(mesh.m_texels.data() + offset, area * 4)) return false;
        Triangle tri{};
        tri.m_offset = offset;
        tri.m_width = w;
        tri.m_height = h;
        tri.m_isSmoke = isSmoke;
        tri.m_light = 1;
        offset += area;
        for (int j = 0; j < 3; ++j)
        {
          const auto* v = values + j * 3;
          const Point p{v[0], v[1], v[2]};
          // Проектор обычных материалов измеряет UV в плитках по 64 пикселя.
          tri.m_corner[j] = {p, (j == 0 ? 0.0f : j == 1 ? 1.0f : values[9]) * w / 64.0f,
                             j == 2 ? h / 64.0f : 0.0f};
        }
        mesh.m_faces.push_back(tri);
      }
      if (offset != pixels || (pov_bridges::isBridge(id) && !fitBridge(mesh, id))) return false;
      if ((ECS::Walls::IsWall(id) || ECS::Walls::IsGate(id)) && !fitBarrier(mesh, id, piece)) return false;
      std::array<Point, 4> peaks{};
      for (const auto& tri : mesh.m_faces)
      {
        if (tri.m_isSmoke) continue;
        for (const auto& vertex : tri.m_corner)
        {
          const auto& p = vertex.m_point;
          mesh.m_radius = std::max(mesh.m_radius, std::max(std::abs(p.x), std::abs(p.y)));
          mesh.m_top = std::max(mesh.m_top, p.z);
          auto& peak = peaks[(p.x >= 0 ? 1 : 0) + (p.y >= 0 ? 2 : 0)];
          if (p.z > peak.z) peak = p;
        }
      }
      if (mesh.m_top <= 0) return false;
      for (auto p : peaks)
      {
        if (p.z > 0) mesh.m_attachments.push_back({p.x, p.y, p.z * 0.85f});
      }
      return true;
    }
  }

  bool loadCatalogModel(int id, int piece, std::uint32_t variant, Model& model)
  {
    std::ifstream file("../assets/pov/buildings.pov", std::ios::binary | std::ios::ate);
    if (!file || id < 0) return false;
    const auto length = file.tellg();
    file.seekg(0);
    std::uint32_t header[2];
    if (!file.read(reinterpret_cast<char*>(header), sizeof(header)) ||
        header[0] != signature || header[1] > maxEntries) return false;
    // У стен учитываем архитектуру и признак башни. У зданий SLP уже учитывает эпоху.
    // Старые каталоги содержат только исходные ID.
    const auto base = static_cast<std::uint32_t>(id);
    const auto post = piece == ECS::Walls::kPost && ECS::Walls::IsWall(id) ? 1u << 24 : 0u;
    const auto key = (variant & spriteTag) ? variant : base | variant | post;
    using Entry = std::array<std::uint32_t, 4>;
    std::array<Entry, maxEntries> index;
    if (!file.read(reinterpret_cast<char*>(index.data()), header[1] * sizeof(Entry))) return false;
    const auto end = index.begin() + header[1];
    const auto find = [&](std::uint32_t value)
    {
      return std::find_if(index.begin(), end, [value](const Entry& item) { return item[0] == value; });
    };
    auto it = find(key);
    if (it == end && key != base) it = find(base);
    if (it != end)
    {
      const auto& entry = *it;
      const auto start = entry[2], size = entry[3];
      if (start < 8 + header[1] * 16 || size > 8 + maxTriangles * 44 + maxPixels * 4 ||
          static_cast<std::streamoff>(start) + size > static_cast<std::streamoff>(length)) return false;
      Block block(size);
      file.seekg(start);
      Model mesh;
      if (!block.read(file) || !decode(block, size, id, piece, mesh)) return false;
      // Необязательная запись ROT1 между блоками. Номер проверяем отдельно,
      // потому что несколько игровых типов могут использовать одну сетку.
      constexpr std::uint32_t rotorTag = 0x31544f52;
      constexpr std::streamoff rotorSize = 24;
      if (static_cast<std::streamoff>(length) - start - size >= rotorSize)
      {
        std::uint32_t info[3];
        if (!file.read(reinterpret_cast<char*>(info), sizeof(info))) return false;
        if (info[0] == rotorTag && info[1] == entry[1])
        {
          float hub[3];
          if (!file.read(reinterpret_cast<char*>(hub), sizeof(hub)) ||
              !info[2] || info[2] >= mesh.m_faces.size()) return false;
          for (float v : hub) if (!std::isfinite(v) || std::abs(v) > 24) return false;
          mesh.m_rotor = {{hub[0], hub[1], hub[2]}, info[2]};
        }
      }
      model = std::move(mesh);
      return true;
    }
    return false;
  }
}
