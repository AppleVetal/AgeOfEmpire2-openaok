#include "BuildingSprites.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <list>
#include <map>
#include <unordered_map>

#include <vector>

#if defined(__SSE2__) || defined(_M_X64)
#include <emmintrin.h>
#endif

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

    // Округление правой и нижней границы после отсечения по краю экрана.
    int endPixel(float edge, int limit)
    {
      if (edge <= 0) return 0;
      if (edge >= limit) return limit;
      const int whole = static_cast<int>(edge);
      return whole + (edge > whole);
    }

    constexpr float edgeTolerance = -0.0001f;

    template<class Pixel>
    void scan(const Sample& a, const Sample& b, const Sample& c, int w, int h, SDL_Rect* bounds, Pixel pixel)
    {
      const float det = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
      if (std::abs(det) < 0.001f) return;
      const int left = std::max(0, static_cast<int>(std::min({a.x, b.x, c.x})));
      const int top = std::max(0, static_cast<int>(std::min({a.y, b.y, c.y})));
      const int right = endPixel(std::max({a.x, b.x, c.x}), w);
      const int bottom = endPixel(std::max({a.y, b.y, c.y}), h);
      if (right <= left || bottom <= top) return;
      if (bounds)
      {
        if (bounds->w == 0) *bounds = {left, top, right - left, bottom - top};
        else
        {
          const int x = std::min(bounds->x, left);
          const int y = std::min(bounds->y, top);
          *bounds = {x, y, std::max(bounds->x + bounds->w, right) - x,
                     std::max(bounds->y + bounds->h, bottom) - y};
        }
      }
      const float dx = (c.y - a.y) / det, dy = (a.x - c.x) / det;
      const float ex = (a.y - b.y) / det, ey = (b.x - a.x) / det;
      int y = top;
#if defined(__SSE2__) || defined(_M_X64)
      // Обрабатываем четыре строки вместе, сохраняя порядок сложений вдоль каждой строки.
      for (; y <= bottom - 4; y += 4)
      {
        const auto row = _mm_sub_ps(_mm_add_ps(_mm_set1_ps(static_cast<float>(y)),
                                               _mm_setr_ps(0.5f, 1.5f, 2.5f, 3.5f)), _mm_set1_ps(a.y));
        const auto start = [&](float u, float v)
        {
          return _mm_add_ps(_mm_set1_ps(u * (left + 0.5f - a.x)), _mm_mul_ps(_mm_set1_ps(v), row));
        };
        auto ss = start(dx, dy);
        auto tt = start(ex, ey);
        // Отсекаем только блоки, для которых одна координата уже за границей
        // во всех четырёх строках и дальше не возрастает.
        static const bool reject = SDL_getenv("OPENAOK_POV_BLOCKS") != nullptr;
        if (reject)
        {
          const auto outside = [](auto v)
          {
            return _mm_movemask_ps(_mm_cmplt_ps(v, _mm_set1_ps(edgeTolerance))) == 15;
          };
          if ((dx <= 0 && outside(ss)) || (ex <= 0 && outside(tt)) ||
              (dx >= 0 && ex >= 0 && outside(_mm_sub_ps(_mm_sub_ps(_mm_set1_ps(1.0f), ss), tt)))) continue;
        }
        for (int x = left; x < right; ++x, ss = _mm_add_ps(ss, _mm_set1_ps(dx)), tt = _mm_add_ps(tt, _mm_set1_ps(ex)))
        {
          const auto rr = _mm_sub_ps(_mm_sub_ps(_mm_set1_ps(1.0f), ss), tt);
          const auto minimum = _mm_min_ps(rr, _mm_min_ps(ss, tt));
          const int mask = _mm_movemask_ps(_mm_cmpge_ps(minimum, _mm_set1_ps(edgeTolerance)));
          if (!mask) continue;
          alignas(16) float r[4], s[4], t[4];
          _mm_store_ps(r, rr);
          _mm_store_ps(s, ss);
          _mm_store_ps(t, tt);
          for (int lane = 0; lane < 4; ++lane)
            if (mask & (1 << lane)) pixel(x, y + lane, r[lane], s[lane], t[lane]);
        }
      }
#endif
      for (; y < bottom; ++y)
      {
        float s = dx * (left + 0.5f - a.x) + dy * (y + 0.5f - a.y);
        float t = ex * (left + 0.5f - a.x) + ey * (y + 0.5f - a.y);
        for (int x = left; x < right; ++x, s += dx, t += ex)
        {
          const float r = 1.0f - s - t;
          if (std::min({r, s, t}) < edgeTolerance) continue;
          pixel(x, y, r, s, t);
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
        scan(a, b, c, size, size, nullptr, [&](int x, int y, float r, float s, float t)
        {
          const int index = y * size + x;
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
      std::vector<Point> m_points;
      std::vector<std::array<std::uint32_t, 3>> m_indices;
      Point m_low{}, m_high{};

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
        const float half = ShadowMap::size * 0.5f / m_base.m_scale;
        m_low = {-half, -half, 0};
        m_high = {half, half, 0};
        // Альфа задаётся при рисовании. В старшем байте храним силу окраски в цвет игрока.
        for (auto& color : m_mesh.m_texels)
        {
          const int r = (color >> 16) & 255, g = (color >> 8) & 255, b = color & 255;
          const Uint32 tint = b > r + 40 && b > g + 32 ? b - std::max(r, g) : 0;
          color = (color & 0xffffff) | (tint << 24);
        }
        // Общие точки проецируем один раз. UV и порядок рисования остаются у граней.
        std::map<std::array<float, 3>, std::uint32_t> indices;
        m_indices.resize(m_fixedCount);
        for (std::size_t i = 0; i < m_fixedCount; ++i)
        {
          const auto& tri = m_mesh.m_faces[i];
          for (std::size_t j = 0; j < 3; ++j)
          {
            const auto& p = tri.m_corner[j].m_point;
            const auto [it, isNew] = indices.try_emplace({p.x, p.y, p.z}, static_cast<std::uint32_t>(m_points.size()));
            if (isNew) m_points.push_back(p);
            m_indices[i][j] = it->second;
            m_low = {std::min(m_low.x, p.x), std::min(m_low.y, p.y), std::min(m_low.z, p.z)};
            m_high = {std::max(m_high.x, p.x), std::max(m_high.y, p.y), std::max(m_high.z, p.z)};
          }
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

    // Отбрасываем только если весь объём вместе с тенью за одной плоскостью.
    bool isOutside(const LitModel& lit, const PovProjection& camera, const BuildingPose& pose)
    {
      const auto& size = camera.m_resolution;
      const float w = size.m_width * 0.5f + 1;
      const float h = size.m_height * 0.5f + 1;
      unsigned planes = 31;
      for (float x : {lit.m_low.x, lit.m_high.x})
        for (float y : {lit.m_low.y, lit.m_high.y})
          for (float z : {lit.m_low.z, lit.m_high.z})
          {
            const auto p = transform(camera, pose, {{x, y, z}, 0, 0});
            const float u = p.x * size.m_focal;
            const float v = p.y * size.m_focal;
            planes &= (p.z < nearPlane - 0.001f ? 1u : 0u) |
                      (u < -w * p.z ? 2u : 0u) | (u > w * p.z ? 4u : 0u) |
                      (v < -h * p.z ? 8u : 0u) | (v > h * p.z ? 16u : 0u);
            if (!planes) return false;
          }
      return true;
    }

    // Хранит точную проекцию до применения тумана и прозрачности в SDL.
    struct CachedSprite
    {
      const LitModel* m_model;
      PovProjection m_camera;
      BuildingPose m_pose;
      SDL_Rect m_rect;
      std::vector<Uint32> m_pixels;
      std::vector<Uint8> m_mask;

      bool matches(const LitModel& model, const PovProjection& camera, const BuildingPose& pose) const
      {
        return m_model == &model && m_pose.m_x == pose.m_x && m_pose.m_y == pose.m_y &&
          m_pose.m_ground == pose.m_ground && m_pose.m_team.r == pose.m_team.r &&
          m_pose.m_team.g == pose.m_team.g && m_pose.m_team.b == pose.m_team.b &&
          m_camera.isSameView(camera);
      }

      std::size_t bytes() const
      {
        return m_pixels.size() * sizeof(Uint32) + m_mask.size();
      }
    };
  }

  // Окна одного разрешения по очереди используют буфер спрайта и загруженные модели.
  struct BuildingSprites::Storage
  {
    std::unordered_map<Uint64, std::shared_ptr<const LitModel>> m_models;
    ShadowMap m_movingShadow;
    std::vector<Triangle> m_blades;
    std::vector<Sample> m_projected;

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
    std::vector<Uint32> m_overlap;
    std::vector<float> m_depth;
    std::vector<SDL_FPoint> m_fire;
    using Stream = std::unique_ptr<SDL_Texture, decltype(&SDL_DestroyTexture)>;
    std::array<Stream, 3> m_streams{{{nullptr, SDL_DestroyTexture}, {nullptr, SDL_DestroyTexture},
                                    {nullptr, SDL_DestroyTexture}}};
    std::size_t m_nextStream = 0;
    SDL_Rect m_bounds{};
    SDL_Point m_shadowMin{}, m_shadowMax{};
    std::list<CachedSprite> m_cache;
    std::size_t m_cacheBytes = 0;
    const CachedSprite* m_current = nullptr;

    void remember(const LitModel& lit, const PovProjection& camera, const BuildingPose& pose)
    {
      // На каждое разрешение один общий кэш всех окон. Маска нужна для выбора
      // объектов сквозь прозрачные участки и не совпадает с альфой тени.
      constexpr std::size_t maxBytes = 32 * 1024 * 1024;
      constexpr std::size_t maxEntries = 256;
      const auto count = static_cast<std::size_t>(m_bounds.w) * m_bounds.h;
      const auto bytes = count * (sizeof(Uint32) + sizeof(Uint8));
      if (bytes > maxBytes) return;
      while (m_cache.size() >= maxEntries || m_cacheBytes + bytes > maxBytes)
      {
        m_cacheBytes -= m_cache.back().bytes();
        m_cache.pop_back();
      }
      m_cache.push_front({&lit, camera, pose, m_bounds, {}, {}});
      auto& entry = m_cache.front();
      entry.m_pixels.resize(count);
      entry.m_mask.resize(count);
      for (int y = 0; y < m_bounds.h; ++y)
      {
        const int src = (y + m_bounds.y) * m_width + m_bounds.x;
        const int dst = y * m_bounds.w;
        std::copy_n(m_pixels.data() + src, m_bounds.w, entry.m_pixels.data() + dst);
        std::transform(m_depth.data() + src, m_depth.data() + src + m_bounds.w,
                       entry.m_mask.data() + dst, [](float depth) { return depth > 0; });
      }
      m_cacheBytes += entry.bytes();
    }

    const LitModel* model(const BuildingPose& pose)
    {
      const Uint64 key = (static_cast<Uint64>(pose.m_id) << 37) |
        (static_cast<Uint64>(pose.m_variant) << 5) |
        (static_cast<Uint64>(pose.m_piece) << 2) | (pose.m_isSite ? 2u : 0u) | (pose.m_isOpen ? 1u : 0u);
      if (const auto it = m_models.find(key); it != m_models.end()) return it->second.get();
      // Окна рисуются последовательно. Последнее закрытое окно освобождает сетки и текстуры.
      static std::unordered_map<Uint64, std::weak_ptr<const LitModel>> shared;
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
      else if (!loadCatalogModel(id, pose.m_piece, pose.m_variant, mesh))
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
        for (auto& stream : m_streams) stream.reset();
        m_cache.clear();
        m_cacheBytes = 0;
        m_bounds = {};
      }
      for (int y = m_bounds.y; y < m_bounds.y + m_bounds.h; ++y)
      {
        const int i = y * m_width + m_bounds.x;
        std::fill_n(m_pixels.data() + i, m_bounds.w, 0u);
        std::fill_n(m_depth.data() + i, m_bounds.w, 0.0f);
      }
      m_bounds = {};
    }

    template<bool TIsAtlas>
    void rasterize(const Sample& a, const Sample& b, const Sample& c, const Triangle& tri,
                   SDL_Color team, const ShadowMap* shadow)
    {
      const auto* tile = TIsAtlas ? m_atlas + tri.m_offset : texture(tri.m_material).data();
      const int light = static_cast<int>(tri.m_light * 256);
      const bool stripe = tri.m_material == Material::Team;
      const int red = stripe ? (team.r + 26) * light / 255 : light;
      const int green = stripe ? (team.g + 26) * light / 255 : light;
      const int blue = stripe ? (team.b + 26) * light / 255 : light;
      scan(a, b, c, m_width, m_height, &m_bounds, [&](int screenX, int screenY, float r, float s, float t)
      {
        const int index = screenY * m_width + screenX;
        if (!TIsAtlas && shadow)
        {
          const float z = 1.0f / (a.z * r + b.z * s + c.z * t);
          const int x = static_cast<int>((a.u * r + b.u * s + c.u * t) * z);
          const int y = static_cast<int>((a.v * r + b.v * s + c.v * t) * z);
          if (x >= 0 && y >= 0 && x < ShadowMap::size && y < ShadowMap::size &&
              shadow->m_sun[y * ShadowMap::size + x] > 0)
          {
            m_pixels[index] = 0x6b181521u;
            m_shadowMin.x = std::min(m_shadowMin.x, screenX);
            m_shadowMin.y = std::min(m_shadowMin.y, screenY);
            m_shadowMax.x = std::max(m_shadowMax.x, screenX);
            m_shadowMax.y = std::max(m_shadowMax.y, screenY);
          }
          return;
        }
        const float inv = a.z * r + b.z * s + c.z * t;
        if (inv <= m_depth[index]) return;
        m_depth[index] = inv;
        const float z = 1.0f / inv;
        const int u = static_cast<int>((a.u * r + b.u * s + c.u * t) * z);
        const int v = static_cast<int>((a.v * r + b.v * s + c.v * t) * z);
        if constexpr (TIsAtlas)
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
          else if (const int tint = texel >> 24)
          {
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
      {
        if (tri.m_width) rasterize<true>(screen[0], screen[i - 1], screen[i], tri, pose.m_team, nullptr);
        else rasterize<false>(screen[0], screen[i - 1], screen[i], tri, pose.m_team, shadow);
      }
    }

    void fixedFace(const LitModel& lit, std::size_t i, const PovProjection& camera, const BuildingPose& pose)
    {
      const auto& tri = lit.m_mesh.m_faces[i];
      const auto& indices = lit.m_indices[i];
      auto a = m_projected[indices[0]];
      auto b = m_projected[indices[1]];
      auto c = m_projected[indices[2]];
      if (a.z == 0 || b.z == 0 || c.z == 0)
      {
        // У ближней плоскости нужны исходные координаты для пересечения рёбер.
        if (a.z != 0 || b.z != 0 || c.z != 0) face(camera, pose, tri);
        return;
      }
      const auto applyUv = [](Sample& sample, const Vertex& vertex)
      {
        sample.u = vertex.m_u * 64 * sample.z;
        sample.v = vertex.m_v * 64 * sample.z;
      };
      applyUv(a, tri.m_corner[0]);
      applyUv(b, tri.m_corner[1]);
      applyUv(c, tri.m_corner[2]);
      if (tri.m_width) rasterize<true>(a, b, c, tri, pose.m_team, nullptr);
      else rasterize<false>(a, b, c, tri, pose.m_team, nullptr);
    }

    void renderModel(const LitModel& lit, const PovProjection& camera, const BuildingPose& pose)
    {
      const auto& model = lit.m_mesh;
      m_atlas = model.m_texels.data();
      const auto& shadows = animate(lit, pose.m_animationMs);
      const float half = ShadowMap::size * 0.5f / shadows.m_scale;
      constexpr float edge = ShadowMap::size / 64.0f;
      const Vertex a{{-half, -half, 0}, 0, 0}, b{{half, -half, 0}, edge, 0};
      const Vertex c{{half, half, 0}, edge, edge}, d{{-half, half, 0}, 0, edge};
      // В SDL передаём только область модели и фактически записанной тени.
      m_shadowMin = {m_width, m_height};
      m_shadowMax = {-1, -1};
      face(camera, pose, {{a, b, c}, Material::Shade, 1}, &shadows);
      face(camera, pose, {{a, c, d}, Material::Shade, 1}, &shadows);
      const SDL_Rect shadowBounds{m_shadowMin.x, m_shadowMin.y,
                                  m_shadowMax.x - m_shadowMin.x + 1, m_shadowMax.y - m_shadowMin.y + 1};
      m_bounds = {};
      m_projected.resize(lit.m_points.size());
      for (std::size_t i = 0; i < lit.m_points.size(); ++i)
      {
        const auto p = transform(camera, pose, {lit.m_points[i], 0, 0});
        m_projected[i] = p.z >= nearPlane ? p.project(camera.m_resolution) : Sample{};
      }
      for (std::size_t i = 0; i < lit.m_fixedCount; ++i)
      {
        const auto& tri = model.m_faces[i];
        if (!tri.m_isSmoke) fixedFace(lit, i, camera, pose);
      }
      for (const auto& tri : m_blades) face(camera, pose, tri);
      if (lit.m_hasSmoke)
      {
        for (std::size_t i = 0; i < lit.m_fixedCount; ++i)
        {
          if (model.m_faces[i].m_isSmoke) fixedFace(lit, i, camera, pose);
        }
        for (std::size_t i = lit.m_fixedCount; i < model.m_faces.size(); ++i)
          if (model.m_faces[i].m_isSmoke) face(camera, pose, model.m_faces[i]);
      }
      // Плоскость тени не пишет глубину. Освещение нужно только внутри самой модели.
      shade(camera, pose, shadows);
      if (m_shadowMax.x >= 0) SDL_UnionRect(&shadowBounds, &m_bounds, &m_bounds);
    }
  };

  BuildingSprites::BuildingSprites() = default;
  BuildingSprites::~BuildingSprites() = default;

  bool BuildingSprites::draw(SDL_Renderer* renderer, const PovProjection& camera, const BuildingPose& pose,
                             bool allowCache, const PovSilhouette* subject)
  {
    if (!m_data) m_data = std::make_unique<Storage>();
    auto& data = *m_data;
    data.m_current = nullptr;
    const auto* lit = data.model(pose);
    if (!lit) return false;
    const auto& model = lit->m_mesh;
    data.m_fire.clear();
    for (const auto& point : model.m_attachments)
    {
      const auto p = transform(camera, pose, {point, 0, 0});
      if (p.z < nearPlane) continue;
      const auto projected = p.project(camera.m_resolution);
      data.m_fire.push_back({projected.x, projected.y});
    }
    const bool isStatic = lit->m_fixedCount == model.m_faces.size();
    if (allowCache && isStatic && data.m_width == camera.m_resolution.m_width && data.m_height == camera.m_resolution.m_height)
    {
      auto& cache = data.m_cache;
      const auto it = std::find_if(cache.begin(), cache.end(), [&](const CachedSprite& entry)
      {
        return entry.matches(*lit, camera, pose);
      });
      if (it != cache.end())
      {
        cache.splice(cache.begin(), cache, it);
        data.m_current = &cache.front();
      }
    }
    if (!data.m_current)
    {
      data.clear(camera.m_resolution);
      if (isStatic && isOutside(*lit, camera, pose)) return true;
      data.renderModel(*lit, camera, pose);
      if (SDL_RectEmpty(&data.m_bounds)) return true;
      if (allowCache && isStatic) data.remember(*lit, camera, pose);
    }
    const auto& bounds = data.m_current ? data.m_current->m_rect : data.m_bounds;
    static const bool rotate = SDL_getenv("OPENAOK_POV_ROTATE") != nullptr;
    auto& stream = data.m_streams[data.m_nextStream];
    if (rotate) data.m_nextStream = (data.m_nextStream + 1) % data.m_streams.size();
    if (!stream)
    {
      Storage::Stream texture{SDL_CreateTexture(renderer, SDL_PIXELFORMAT_ARGB8888,
        SDL_TEXTUREACCESS_STREAMING, data.m_width, data.m_height), SDL_DestroyTexture};
      if (!texture || SDL_SetTextureBlendMode(texture.get(), SDL_BLENDMODE_BLEND) != 0) return false;
      stream = std::move(texture);
    }
    auto* tex = stream.get();
    const Uint32* pixels = data.m_current ? data.m_current->m_pixels.data() :
      data.m_pixels.data() + bounds.y * data.m_width + bounds.x;
    const int stride = data.m_current ? bounds.w : data.m_width;
    SDL_SetTextureAlphaMod(tex, pose.m_opacity);
    if (pose.m_isFogged) SDL_SetTextureColorMod(tex, 112, 119, 125);
    else SDL_SetTextureColorMod(tex, 255, 255, 255);
    if (SDL_UpdateTexture(tex, &bounds, pixels, stride * sizeof(Uint32)) != 0) return false;
    // Маска меняется даже при неподвижной камере. Сам кэш постройки остаётся непрозрачным.
    SDL_Rect overlap;
    if (subject && SDL_IntersectRect(&bounds, &subject->m_bounds, &overlap))
    {
      const auto& box = subject->m_bounds;
      data.m_overlap.resize(static_cast<std::size_t>(overlap.w) * overlap.h);
      for (int y = 0; y < overlap.h; ++y)
      {
        const int src = (overlap.y + y - bounds.y) * stride + overlap.x - bounds.x;
        const int mask = (overlap.y + y - box.y) * box.w + overlap.x - box.x;
        for (int x = 0; x < overlap.w; ++x)
        {
          const Uint32 color = pixels[src + x];
          data.m_overlap[y * overlap.w + x] = subject->m_mask[mask + x] && (color >> 24) > 64 ?
            (color & 0xffffffu) | 0x40000000u : color;
        }
      }
      if (SDL_UpdateTexture(tex, &overlap, data.m_overlap.data(), overlap.w * sizeof(Uint32)) != 0) return false;
    }
    return SDL_RenderCopy(renderer, tex, &bounds, &bounds) == 0;
  }

  SDL_FPoint BuildingSprites::dimensions(int id, int piece, Uint32 variant)
  {
    if (!m_data) m_data = std::make_unique<Storage>();
    BuildingPose pose{};
    pose.m_id = id;
    pose.m_piece = piece;
    pose.m_variant = variant;
    const auto* lit = m_data->model(pose);
    if (!lit) return {};
    return {lit->m_mesh.m_radius, lit->m_mesh.m_top};
  }

  bool BuildingSprites::covers(int x, int y) const
  {
    if (m_data && m_data->m_current)
    {
      const auto& entry = *m_data->m_current;
      const auto& r = entry.m_rect;
      return x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h &&
        entry.m_mask[(y - r.y) * r.w + x - r.x];
    }
    return m_data && x >= 0 && y >= 0 && x < m_data->m_width && y < m_data->m_height &&
           m_data->m_depth[y * m_data->m_width + x] > 0;
  }

  SDL_FPoint BuildingSprites::attachment(int index) const
  {
    if (!m_data || m_data->m_fire.empty()) return {-10000, -10000};
    return m_data->m_fire[index % m_data->m_fire.size()];
  }
}
