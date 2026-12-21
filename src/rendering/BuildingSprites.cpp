#include "BuildingSprites.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <unordered_map>

#include <vector>

#include "BuildingModels.h"
#include "core/ConfigManager.h"
#include "ecs/BuildingGeometry.h"

namespace Rendering
{
  namespace
  {
    using namespace building_models;
    constexpr float nearPlane = 0.16f;

    Uint32 rgb(int r, int g, int b)
    {
      return 0xff000000u | (std::clamp(r, 0, 255) << 16) | (std::clamp(g, 0, 255) << 8) | std::clamp(b, 0, 255);
    }

    int grain(unsigned x, unsigned y)
    {
      unsigned a = x * 0x85ebca6bu + y * 0xc2b2ae35u;
      a = (a ^ (a >> 16)) * 0x7feb352du;
      return static_cast<int>((a ^ (a >> 15)) & 63) - 32;
    }

    // Бесшовный рисунок материалов в локальных координатах стен и скатов.
    Uint32 texel(Material m, int x, int y)
    {
      using M = Material;
      const int noise = grain(x, y);
      auto paint = [](int r, int g, int b, int n) { return rgb(r + n, g + n, b + n); };
      switch (m)
      {
      case M::Stone:
      case M::CutStone:
      {
        const int row = y / 8, u = (x + row * 7) % 16;
        const int edge = (y % 8 == 0 || !u) ? -47 : (y % 8 == 7 || u == 1 ? 34 : 0);
        const int n = noise / 2 + grain((x + row * 7) / 16, row) / 2 + edge;
        return m == M::Stone ? paint(144, 142, 137, n) : paint(188, 174, 145, n);
      }
      case M::Slate:
      case M::Clay:
      {
        const int u = (x + y / 4 * 4) % 8;
        const int n = noise / 3 + (y % 4 == 0 ? -45 : y % 4 == 1 ? 22 : 0) + (!u ? -32 : u < 4 ? 14 : -2);
        return m == M::Slate ? paint(83, 96, 111, n) : paint(168, 80, 43, n);
      }
      case M::Straw: return paint(184, 141, 75, noise / 2 + grain(x, y / 16) + (y % 16 - 8) * 2);
      case M::Boards: return paint(141, 93, 53, noise / 3 + grain(x, y / 32) / 2 + (x % 8 == 0 ? -49 : 0));
      case M::Timber: return paint(80, 47, 26, grain(x, y / 16) / 3 + noise / 4);
      case M::Plaster: return paint(227, 205, 160, noise / 3 + grain(x / 4, y / 3) / 5);
      case M::Iron: return paint(61, 67, 74, noise / 3);
      case M::Glass: return paint(36, 47, 55, (x + y) % 9 < 2 ? 32 : noise / 2);
      case M::Gold: return paint(248, 180, 51, noise);
      case M::Team: return paint(242, 242, 242, noise / 3 - (x % 8) * 4);
      case M::Canvas: return paint(228, 208, 171, noise / 5 - (x % 8) * 3);
      case M::Earth: return paint(107, 77, 42, noise);
      case M::Field: return paint(161, 151, 56, noise + grain(x, y / 8));
      case M::Leaves: return paint(69, 108, 35, noise + grain(x / 2, y / 2));
      case M::Water: return paint(48, 103, 124, grain(x / 8, y) / 2);
      default: return paint(26, 20, 16, noise / 6);
      }
    }

    using Tile = std::array<Uint32, 64 * 64>;

    const Tile& texture(Material material)
    {
      static const auto tiles = []
      {
        std::array<Tile, static_cast<int>(Material::Count)> result{};
        for (std::size_t m = 0; m < result.size(); ++m)
          for (int p = 0; p < 64 * 64; ++p)
            result[m][p] = texel(static_cast<Material>(m), p % 64, p / 64);
        return result;
      }();
      return tiles[static_cast<int>(material)];
    }

    // До проекции хранит положение в камере, после неё — экранные x, y и 1/z, u/z, v/z.
    struct Sample
    {
      float x, y, z, u, v;

      Sample intersect(const Sample& b) const
      {
        const float f = (nearPlane - z) / (b.z - z);
        return {x + (b.x - x) * f, y + (b.y - y) * f, nearPlane, u + (b.u - u) * f, v + (b.v - v) * f};
      }

      constexpr Sample project(const PovResolution& resolution) const
      {
        const float inv = 1.0f / z;
        return {resolution.m_width * 0.5f + x * resolution.m_focal * inv,
                resolution.m_height * 0.5f + y * resolution.m_focal * inv,
                inv, u * 64 * inv, v * 64 * inv};
      }
    };

    template<class Pixel>
    void scan(const Sample& a, const Sample& b, const Sample& c, int w, int h, SDL_Rect* bounds, Pixel pixel)
    {
      const float det = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
      if (std::abs(det) < 0.001f) return;
      const int left = std::max(0, static_cast<int>(std::min({a.x, b.x, c.x})));
      const int top = std::max(0, static_cast<int>(std::min({a.y, b.y, c.y})));
      const int right = std::min(w, static_cast<int>(std::ceil(std::max({a.x, b.x, c.x}))));
      const int bottom = std::min(h, static_cast<int>(std::ceil(std::max({a.y, b.y, c.y}))));
      if (right <= left || bottom <= top) return;
      const SDL_Rect rect{left, top, right - left, bottom - top};
      if (bounds) SDL_UnionRect(&rect, bounds, bounds);
      const float dx = (c.y - a.y) / det, dy = (a.x - c.x) / det;
      const float ex = (a.y - b.y) / det, ey = (b.x - a.x) / det;
      for (int y = top; y < bottom; ++y)
      {
        float s = dx * (left + 0.5f - a.x) + dy * (y + 0.5f - a.y);
        float t = ex * (left + 0.5f - a.x) + ey * (y + 0.5f - a.y);
        for (int x = left; x < right; ++x, s += dx, t += ex)
        {
          const float r = 1.0f - s - t;
          if (std::min({r, s, t}) < -0.0001f) continue;
          pixel(y * w + x, r, s, t);
        }
      }
    }

    // Высота поверхности для каждого луча солнца в локальных координатах.
    struct ShadowMap
    {
      static constexpr int size = 192;
      float m_scale = 1;
      std::vector<float> m_sun;

      Sample sunlight(Point p) const
      {
        return {(p.x - p.z * 0.53f) * m_scale + size / 2, (p.y + p.z * 0.36f) * m_scale + size / 2,
                p.z, 0, 0};
      }

      void cast(const Triangle& tri)
      {
        const auto a = sunlight(tri.m_corner[0].m_point);
        const auto b = sunlight(tri.m_corner[1].m_point);
        const auto c = sunlight(tri.m_corner[2].m_point);
        scan(a, b, c, size, size, nullptr, [&](int index, float r, float s, float t)
        {
          m_sun[index] = std::max(m_sun[index], r * a.z + s * b.z + t * c.z);
        });
      }

      int shadow(Point p) const
      {
        const auto hit = sunlight(p);
        const int x = static_cast<int>(hit.x - 0.5f), y = static_cast<int>(hit.y - 0.5f);
        if (x < 0 || y < 0 || x + 1 >= size || y + 1 >= size) return 0;
        const auto* h = m_sun.data() + y * size + x;
        const float bias = p.z + 1.65f / m_scale;
        return (h[0] > bias) + (h[1] > bias) + (h[size] > bias) + (h[size + 1] > bias);
      }
    };

    constexpr float diagonal = 0.7071067812f;

    // Хранит неизменяемую сетку и тени неподвижных частей для всех окон.
    struct LitModel
    {
      Model m_mesh;
      ShadowMap m_base;
      std::size_t m_fixedCount;
      bool m_hasSmoke = false;

      explicit LitModel(Model mesh)
        : m_mesh(std::move(mesh)),
          m_fixedCount(m_mesh.m_rotor.m_firstFace ? m_mesh.m_rotor.m_firstFace : m_mesh.m_faces.size())
      {
        float extent = std::max(0.5f, m_mesh.m_radius + m_mesh.m_top * 0.54f);
        // Оставляем запас под проекцию полной окружности даже при наклонных крыльях.
        const Point hub = m_mesh.m_rotor.m_hub;
        for (auto i = m_fixedCount; i < m_mesh.m_faces.size(); ++i)
        {
          for (const auto& v : m_mesh.m_faces[i].m_corner)
          {
            const Point d = v.m_point - hub;
            const float axial = (d.x + d.y) * 0.5f;
            const float radius = std::hypot((d.x - d.y) * diagonal, d.z);
            extent = std::max({extent, std::abs(hub.x + axial - hub.z * 0.53f) + radius * 0.89f,
                               std::abs(hub.y + axial + hub.z * 0.36f) + radius * 0.8f});
          }
        }
        m_base.m_scale = (ShadowMap::size / 2 - 2) / extent;
        m_base.m_sun.resize(ShadowMap::size * ShadowMap::size);
        for (std::size_t i = 0; i < m_fixedCount; ++i)
        {
          const auto& tri = m_mesh.m_faces[i];
          if (tri.m_isSmoke) m_hasSmoke = true;
          else m_base.cast(tri);
        }
      }
    };

    Sample transform(const PovProjection& camera, const BuildingPose& pose, Vertex v)
    {
      const auto p = v.m_point;
      const float x = p.x + pose.m_x, y = p.y + pose.m_y;
      const float drop = camera.m_z - pose.m_ground - p.z;
      return {camera.side(x, y), drop * camera.m_cos - camera.depth(x, y) * camera.m_sin,
              camera.distance(x, y, p.z + pose.m_ground), v.m_u, v.m_v};
    }
  }

  // Окна одного разрешения по очереди используют буфер спрайта и загруженные модели.
  struct BuildingSprites::Storage
  {
    std::unordered_map<int, std::shared_ptr<const LitModel>> m_models;
    ShadowMap m_movingShadow;
    std::vector<Triangle> m_blades;

    const ShadowMap& animate(const LitModel& lit, Uint64 timeMs)
    {
      const auto& mesh = lit.m_mesh;
      const auto count = mesh.m_faces.size() - lit.m_fixedCount;
      m_blades.resize(count);
      if (!count) return lit.m_base;

      m_movingShadow = lit.m_base;
      const Point hub = mesh.m_rotor.m_hub;
      // В галерее фаза растёт на радиан за 1550 мс. Поворот всегда
      // отсчитывается от исходных вершин, без накопления погрешности.
      const double phase = static_cast<double>(timeMs) / 1550.0;
      const float c = static_cast<float>(std::cos(phase));
      const float s = static_cast<float>(std::sin(phase));
      for (std::size_t i = 0; i < count; ++i)
      {
        auto& tri = m_blades[i];
        tri = mesh.m_faces[lit.m_fixedCount + i];
        for (auto& v : tri.m_corner)
        {
          const Point d = v.m_point - hub;
          const float axial = (d.x + d.y) * 0.5f;
          const float u = (d.x - d.y) * diagonal;
          const float lateral = (u * c - d.z * s) * diagonal;
          v.m_point = hub + Point{axial + lateral, axial - lateral, u * s + d.z * c};
        }
        m_movingShadow.cast(tri);
      }
      return m_movingShadow;
    }

    const Uint32* m_atlas = nullptr;
    int m_width = 0;
    int m_height = 0;
    std::vector<Uint32> m_pixels;
    std::vector<float> m_depth;
    std::vector<SDL_FPoint> m_fire;
    std::unique_ptr<SDL_Texture, decltype(&SDL_DestroyTexture)> m_texture{nullptr, SDL_DestroyTexture};
    SDL_Rect m_bounds{};

    const LitModel* model(const BuildingPose& pose)
    {
      const int key = pose.m_id * 32 + pose.m_piece * 4 + pose.m_isSite * 2 + pose.m_isOpen;
      if (const auto it = m_models.find(key); it != m_models.end()) return it->second.get();
      // Окна рисуются последовательно. Последнее закрытое окно освобождает сетки и текстуры.
      static std::unordered_map<int, std::weak_ptr<const LitModel>> shared;
      auto& slot = shared[key];
      if (auto loaded = slot.lock()) return m_models.emplace(key, std::move(loaded)).first->second.get();
      const auto& cfg = Core::ConfigManager::Get();
      auto name = cfg.GetUnitDatName(pose.m_id);
      int id = pose.m_id;
      if (pose.m_isOpen && name.size() >= 4 && name.compare(0, 2, "GT") == 0 && name[3] == 'A')
      {
        name[3] = 'B';
        id = cfg.GetUnitIdByName(name);
      }
      Model mesh;
      if (pose.m_isSite)
      {
        const auto area = ECS::Buildings::FootprintOf(id);
        mesh = makeModel(name, area.x.high - area.x.low + 1, area.y.high - area.y.low + 1,
                         pose.m_piece, true, pose.m_isOpen);
      }
      else if (!loadCatalogModel(id, pose.m_piece, mesh))
      {
        SDL_SetError("POV catalog read failed: id=%d", id);
        return nullptr;
      }
      auto loaded = std::make_shared<const LitModel>(std::move(mesh));
      slot = loaded;
      return m_models.emplace(key, std::move(loaded)).first->second.get();
    }

    void clear(const PovResolution& resolution)
    {
      if (m_width != resolution.m_width || m_height != resolution.m_height)
      {
        m_width = resolution.m_width;
        m_height = resolution.m_height;
        m_pixels.assign(m_width * m_height, 0u);
        m_depth.assign(m_width * m_height, 0.0f);
        m_texture.reset();
        m_bounds = {};
      }
      for (int y = m_bounds.y; y < m_bounds.y + m_bounds.h; ++y)
      {
        const int i = y * m_width + m_bounds.x;
        std::fill_n(m_pixels.data() + i, m_bounds.w, 0u);
        std::fill_n(m_depth.data() + i, m_bounds.w, 0.0f);
      }
      m_bounds = {};
      m_fire.clear();
    }

    void rasterize(const Sample& a, const Sample& b, const Sample& c, const Triangle& tri,
                   SDL_Color team, const ShadowMap* shadow)
    {
      const auto* tile = tri.m_width ? m_atlas + tri.m_offset : texture(tri.m_material).data();
      const int light = static_cast<int>(tri.m_light * 256);
      const bool stripe = tri.m_material == Material::Team;
      const int red = stripe ? (team.r + 26) * light / 255 : light;
      const int green = stripe ? (team.g + 26) * light / 255 : light;
      const int blue = stripe ? (team.b + 26) * light / 255 : light;
      scan(a, b, c, m_width, m_height, &m_bounds, [&](int index, float r, float s, float t)
      {
        if (shadow)
        {
          const float z = 1.0f / (a.z * r + b.z * s + c.z * t);
          const int x = static_cast<int>((a.u * r + b.u * s + c.u * t) * z);
          const int y = static_cast<int>((a.v * r + b.v * s + c.v * t) * z);
          if (x >= 0 && y >= 0 && x < ShadowMap::size && y < ShadowMap::size &&
              shadow->m_sun[y * ShadowMap::size + x] > 0) m_pixels[index] = 0x6b181521u;
          return;
        }
        const float inv = a.z * r + b.z * s + c.z * t;
        if (inv <= m_depth[index]) return;
        m_depth[index] = inv;
        const float z = 1.0f / inv;
        const int u = static_cast<int>((a.u * r + b.u * s + c.u * t) * z);
        const int v = static_cast<int>((a.v * r + b.v * s + c.v * t) * z);
        if (tri.m_width)
        {
          const Uint32 texel = tile[std::clamp(v, 0, tri.m_height - 1) * tri.m_width +
                                    std::clamp(u, 0, tri.m_width - 1)];
          const int cr = (texel >> 16) & 255, cg = (texel >> 8) & 255, cb = texel & 255;
          if (tri.m_isSmoke)
          {
            const auto under = m_pixels[index];
            if ((under >> 24) == 255)
              m_pixels[index] = (rgb((cr + static_cast<int>((under >> 16) & 255)) / 2, (cg + static_cast<int>((under >> 8) & 255)) / 2,
                                     (cb + static_cast<int>(under & 255)) / 2) & 0xffffff) | 0xfe000000;
            else if ((under >> 24) != 254) m_pixels[index] = 0x73000000 | (texel & 0xffffff);
          }
          else if (cb > cr + 40 && cb > cg + 32)
          {
            const int tint = cb - std::max(cr, cg);
            m_pixels[index] = rgb(cr + team.r * tint / 255, cg + team.g * tint / 255,
                                  cb - tint + team.b * tint / 255);
          }
          else m_pixels[index] = 0xff000000 | (texel & 0xffffff);
          return;
        }
        const auto color = tile[(v & 63) * 64 + (u & 63)];
        m_pixels[index] = rgb(((color >> 16) & 255) * red >> 8, ((color >> 8) & 255) * green >> 8,
                              (color & 255) * blue >> 8);
      });
    }

    void shade(const PovProjection& camera, const BuildingPose& pose, const ShadowMap& model)
    {
      // Восстанавливаем локальные координаты только для видимой поверхности.
      for (int y = m_bounds.y; y < m_bounds.y + m_bounds.h; ++y)
      {
        const float vertical = (y + 0.5f - m_height / 2) / camera.m_resolution.m_focal;
        for (int x = m_bounds.x; x < m_bounds.x + m_bounds.w; ++x)
        {
          const int i = y * m_width + x;
          if (m_depth[i] <= 0) continue;
          const float distance = 1.0f / m_depth[i];
          const float d = distance * (camera.m_cos - vertical * camera.m_sin);
          const float side = distance * (x + 0.5f - m_width / 2) / camera.m_resolution.m_focal;
          const float drop = distance * (camera.m_sin + vertical * camera.m_cos);
          const auto& f = camera.m_forward;
          const Point p{camera.m_eye.x - pose.m_x + f.x * d - f.y * side,
                        camera.m_eye.y - pose.m_y + f.y * d + f.x * side,
                        camera.m_z - pose.m_ground - drop};
          const int shadow = model.shadow(p);
          const int shade = 256 - shadow * 20 - static_cast<int>(std::clamp(0.24f - p.z, 0.0f, 0.24f) * 160);
          const auto color = m_pixels[i];
          if ((color >> 24) == 0x73) continue;
          m_pixels[i] = rgb(((color >> 16) & 255) * shade >> 8, ((color >> 8) & 255) * shade >> 8,
                            (color & 255) * (shade + shadow * 4) >> 8);
        }
      }
    }

    void face(const PovProjection& camera, const BuildingPose& pose, const Triangle& tri,
              const ShadowMap* shadow = nullptr)
    {
      Sample corners[3];
      for (int i = 0; i < 3; ++i)
      {
        corners[i] = transform(camera, pose, tri.m_corner[i]);
      }

      // Отсекаем ближней плоскостью до деления на глубину, в том числе при проходе под аркой.
      Sample screen[4];
      int count = 0;
      auto prev = corners[2];
      for (const auto& p : corners)
      {
        if ((p.z >= nearPlane) != (prev.z >= nearPlane))
          screen[count++] = prev.intersect(p).project(camera.m_resolution);
        if (p.z >= nearPlane) screen[count++] = p.project(camera.m_resolution);
        prev = p;
      }
      for (int i = 2; i < count; ++i)
        rasterize(screen[0], screen[i - 1], screen[i], tri, pose.m_team, shadow);
    }
  };

  BuildingSprites::BuildingSprites() = default;
  BuildingSprites::~BuildingSprites() = default;

  bool BuildingSprites::draw(SDL_Renderer* renderer, const PovProjection& camera, const BuildingPose& pose)
  {
    if (!m_data) m_data = std::make_unique<Storage>();
    auto& data = *m_data;
    data.clear(camera.m_resolution);
    const auto* lit = data.model(pose);
    if (!lit) return false;
    const auto& model = lit->m_mesh;
    data.m_atlas = model.m_texels.data();
    const auto& shadows = data.animate(*lit, pose.m_animationMs);
    const float half = ShadowMap::size * 0.5f / shadows.m_scale;
    constexpr float edge = ShadowMap::size / 64.0f;
    const Vertex a{{-half, -half, 0}, 0, 0}, b{{half, -half, 0}, edge, 0};
    const Vertex c{{half, half, 0}, edge, edge}, d{{-half, half, 0}, 0, edge};
    data.face(camera, pose, {{a, b, c}, Material::Shade, 1}, &shadows);
    data.face(camera, pose, {{a, c, d}, Material::Shade, 1}, &shadows);
    for (std::size_t i = 0; i < lit->m_fixedCount; ++i)
    {
      const auto& tri = model.m_faces[i];
      if (!tri.m_isSmoke) data.face(camera, pose, tri);
    }
    for (const auto& tri : data.m_blades) data.face(camera, pose, tri);
    if (lit->m_hasSmoke)
    {
      for (const auto& tri : model.m_faces)
      {
        if (tri.m_isSmoke) data.face(camera, pose, tri);
      }
    }
    data.shade(camera, pose, shadows);
    for (const auto& point : model.m_attachments)
    {
      const auto p = transform(camera, pose, {point, 0, 0});
      if (p.z < nearPlane) continue;
      const auto projected = p.project(camera.m_resolution);
      data.m_fire.push_back({projected.x, projected.y});
    }

    const auto& bounds = data.m_bounds;
    if (SDL_RectEmpty(&bounds)) return true;
    if (!data.m_texture)
    {
      decltype(data.m_texture) texture{SDL_CreateTexture(renderer, SDL_PIXELFORMAT_ARGB8888,
        SDL_TEXTUREACCESS_STREAMING, data.m_width, data.m_height), SDL_DestroyTexture};
      if (!texture || SDL_SetTextureBlendMode(texture.get(), SDL_BLENDMODE_BLEND) != 0) return false;
      data.m_texture = std::move(texture);
    }
    auto* tex = data.m_texture.get();
    const Uint32* pixels = data.m_pixels.data() + bounds.y * data.m_width + bounds.x;
    SDL_SetTextureAlphaMod(tex, pose.m_opacity);
    if (pose.m_isFogged) SDL_SetTextureColorMod(tex, 112, 119, 125);
    else SDL_SetTextureColorMod(tex, 255, 255, 255);
    return SDL_UpdateTexture(tex, &bounds, pixels, data.m_width * sizeof(Uint32)) == 0 &&
           SDL_RenderCopy(renderer, tex, &bounds, &bounds) == 0;
  }

  SDL_FPoint BuildingSprites::dimensions(int id)
  {
    if (!m_data) m_data = std::make_unique<Storage>();
    BuildingPose pose{};
    pose.m_id = id;
    const auto* lit = m_data->model(pose);
    if (!lit) return {};
    return {lit->m_mesh.m_radius, lit->m_mesh.m_top};
  }

  bool BuildingSprites::covers(int x, int y) const
  {
    return m_data && x >= 0 && y >= 0 && x < m_data->m_width && y < m_data->m_height &&
           m_data->m_depth[y * m_data->m_width + x] > 0;
  }

  SDL_FPoint BuildingSprites::attachment(int index) const
  {
    if (!m_data || m_data->m_fire.empty()) return {-10000, -10000};
    return m_data->m_fire[index % m_data->m_fire.size()];
  }
}
