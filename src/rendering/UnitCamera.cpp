#include "UnitCamera.h"
#include "core/Profile.h"
#include "PovOutput.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "BuildingSprites.h"
#include "BuildingModels.h"
#include "verify/PovTour.h"
#include "EntityRenderer.h"
#include "Ground.h"
#include "Messages.h"
#include "PovBridges.h"
#include "PovCliffs.h"
#include "TerrainRenderer.h"
#include "Text.h"
#include "core/FixedMath.h"
#include "core/UnitControl.h"
#include "ecs/components/Animation.h"
#include "ecs/components/Selectable.h"
#include "core/IsometricMath.h"
#include "core/ConfigManager.h"
#include "ecs/components/PartOf.h"
#include "ecs/BuildingGeometry.h"
#include "ecs/Flight.h"
#include "ecs/Navigation.h"
#include "ecs/Players.h"
#include "ecs/Selection.h"
#include "ecs/Walls.h"
#include "ecs/components/Identity.h"
#include "core/Rules.h"
#include "ecs/Simulation.h"
#include "ecs/Vision.h"
#include "ecs/components/Building.h"
#include "ecs/components/Doppelganger.h"
#include "ecs/components/Gate.h"
#include "ecs/components/Health.h"
#include "ecs/components/Mortal.h"
#include "ecs/components/Owner.h"
#include "ecs/components/Sprite.h"
#include "ecs/components/SpritePieces.h"
#include "ecs/components/Transform.h"
#include "hal/GraphicCache.h"
#include "hal/Window.h"

namespace Rendering
{
  namespace
  {
    namespace components = ECS::Components;

    // Интерфейс, начальный размер окна и чувствительность обзора остаются в базовых координатах.
    constexpr int width = PovResolution::baseWidth;
    constexpr int height = PovResolution::baseHeight;
    constexpr float pixelsPerTile = 64.0f;
    constexpr float turn = 6.28318530718f;
    constexpr float headingStep = turn / 256.0f;
    constexpr int range = 22;
    constexpr int framesPerSecond = 30;

    constexpr PovResolution resolutionFor(int contentWidth, int maxWidth)
    {
      for (const int candidate : Core::Profile::povWidths)
      {
        if (candidate >= contentWidth || candidate >= maxWidth) return PovResolution{candidate};
      }
      return PovResolution{Core::Profile::povWidths.back()};
    }

    static_assert(resolutionFor(1920, 800).m_height == 450);
    static_assert(resolutionFor(1920, 1280).m_height == 720);
    static_assert(resolutionFor(1280, 1920).m_height == 720);
    static_assert(resolutionFor(1281, 1920).m_height == 1080);

    constexpr SDL_Rect contentRect(int w, int h)
    {
      const int cw = static_cast<int>(std::min<int64_t>(w, (int64_t{h} * width + height / 2) / height));
      const int ch = static_cast<int>(std::min<int64_t>(h, (int64_t{w} * height + width / 2) / width));
      return {(w - cw) / 2, (h - ch) / 2, cw, ch};
    }

    // Между нажатием и следующим кадром размер окна может измениться.
    constexpr SDL_Point framePoint(SDL_FPoint point, const PovResolution& resolution)
    {
      return {static_cast<int>(point.x * resolution.m_width), static_cast<int>(point.y * resolution.m_height)};
    }

    Uint32 eventWindow(const SDL_Event& event)
    {
      switch (event.type)
      {
      case SDL_WINDOWEVENT: return event.window.windowID;
      case SDL_KEYDOWN:
      case SDL_KEYUP: return event.key.windowID;
      case SDL_TEXTINPUT: return event.text.windowID;
      case SDL_TEXTEDITING: return event.edit.windowID;
      case SDL_MOUSEMOTION: return event.motion.windowID;
      case SDL_MOUSEBUTTONDOWN:
      case SDL_MOUSEBUTTONUP: return event.button.windowID;
      case SDL_MOUSEWHEEL: return event.wheel.windowID;
      case SDL_FINGERDOWN:
      case SDL_FINGERUP:
      case SDL_FINGERMOTION: return event.tfinger.windowID;
      default: return 0;
      }
    }

    bool canFollow(const entt::registry& registry, entt::entity unit)
    {
      return registry.valid(unit) &&
        registry.all_of<components::Transform, components::Sprite, components::Owner, components::Health>(unit) &&
        !registry.any_of<components::Building, components::Dying, components::Corpse>(unit) &&
        registry.get<components::Owner>(unit).player_id == Core::LocalPlayer() &&
        registry.get<components::Health>(unit).current_hp > 0;
    }

    SDL_FPoint position(const components::Transform& transform, float alpha)
    {
      const auto& prev = transform.previous_position;
      const auto& now = transform.position;
      return {prev.x.ToFloat() + (now.x.ToFloat() - prev.x.ToFloat()) * alpha,
              prev.y.ToFloat() + (now.y.ToFloat() - prev.y.ToFloat()) * alpha};
    }

    // В 2D смещения ворот уже включены в слои спрайта. В POV вся модель
    // привязана к середине занимаемых клеток, в том числе в тумане войны.
    SDL_FPoint gateOffset(int id)
    {
      const auto area = ECS::Buildings::FootprintOf(id);
      return {(area.x.low + area.x.high) * 0.5f, (area.y.low + area.y.high) * 0.5f};
    }

    Uint32 buildingVariant(const entt::registry& registry, entt::entity entity, Core::PlayerId owner, bool isBarrier)
    {
      if (!isBarrier)
      {
        const auto* sprite = registry.try_get<components::Sprite>(entity);
        return sprite && sprite->slp_id >= 0 ? building_models::spriteTag | static_cast<Uint32>(sprite->slp_id) : 0u;
      }
      const auto* player = ECS::Players::Find(registry, owner);
      const auto& style = Core::ConfigManager::Get().CivArchitecture(player ? player->civ : 1);
      return style.empty() ? 0u : static_cast<Uint32>(style.front()) << 16;
    }

    int wallPiece(const entt::registry& registry, entt::entity entity, entt::entity root)
    {
      // У стен без базового SLP направление задают соседние клетки.
      const auto* sprite = registry.try_get<components::Sprite>(entity);
      return sprite ? std::clamp<int>(sprite->heading / 32, ECS::Walls::kAlongY, ECS::Walls::kDown) :
                      ECS::Walls::PieceOf(registry, root);
    }

    // Настил нужен ещё до установки камеры, в том числе когда центр пролёта за спиной.
    void collectBridges(const entt::registry& registry, const Physics::Grid& grid, SDL_FPoint at,
                        std::vector<pov_bridges::Span>& spans)
    {
      const auto player = Core::LocalPlayer();
      registry.view<const components::Identity>().each([&](entt::entity entity, const auto& identity)
      {
        if (!pov_bridges::isBridge(identity.unit_id)) return;
        const auto* transform = registry.try_get<components::Transform>(entity);
        if (!transform || registry.any_of<components::Dying, components::Corpse>(entity)) return;
        const auto p = position(*transform, 1.0f);
        if (std::abs(p.x - at.x) > range + 12 || std::abs(p.y - at.y) > range + 12 ||
            !ECS::Vision::Shows(registry, player, entity)) return;
        spans.push_back({identity.unit_id, p.x, p.y, Ground::HeightPx(grid, p.x, p.y) / pixelsPerTile});
      });
    }

    float surfaceHeight(const std::vector<pov_bridges::Span>& spans, const Physics::Grid& grid, float x, float y)
    {
      float z = Ground::HeightPx(grid, x, y) / pixelsPerTile;
      for (const auto& span : spans) z = std::max(z, span.surface(x, y, z));
      return z;
    }

    bool isLandUnit(const entt::registry& registry, const Physics::Grid& grid, entt::entity entity)
    {
      return registry.all_of<components::Animation>(entity) && !ECS::flight::isFlying(registry, entity) &&
        Physics::BaseLayer(ECS::Navigation::LayerOf(registry, grid, entity)) == Physics::kLand;
    }

    // Высоту глаз оцениваем по первому кадру покоя, чтобы шаги не раскачивали камеру.
    float eyeHeight(const entt::registry& registry, entt::entity unit, const components::Sprite& sprite)
    {
      const auto* animation = registry.try_get<components::Animation>(unit);
      const int id = animation ? animation->slp[static_cast<int>(components::AnimState::Idle)] : sprite.slp_id;
      const auto* atlas = id >= 0 ? HAL::GraphicCache::Get().GetAtlas(static_cast<uint32_t>(id)) : nullptr;
      // У составных спрайтов может не быть собственного кадра. Ограничиваем высоту и для высоких мачт.
      const float top = atlas && !atlas->frames.empty() ? atlas->frames.front().hotspot_y : 0;
      return std::clamp(top * 0.88f, 24.0f, 72.0f) / pixelsPerTile;
    }

    // Хранит поворот относительно курса и вертикальный угол обзора.
    struct Look
    {
      float m_offset = 0.0f;
      float m_elevation = 0.0f;
    };

    // Хранит положение внешней камеры относительно юнита или здания.
    struct Orbit
    {
      Look m_look{0.0f, 0.5105f};
      float m_distance = 4.2f;
      bool m_overhead = false;
      entt::entity m_focus = entt::null;
    };

    // Задаёт точку на экране и масштаб в пикселях на клетку.
    struct Projection
    {
      SDL_FPoint m_point;
      float m_scale;
    };

    // Проецирует местность и спрайты из координат карты в кадр наблюдения.
    struct Camera : PovProjection
    {
      int m_heading = 0;
      int m_terrainRange = range;
      bool m_allowCache = false;
      bool m_isFirstPerson = false;

      Camera(PovResolution size, float yaw) : PovProjection(size)
      {
        // Нулевое направление игры (юг) совпадает с диагональю (+x, +y).
        m_forward = {std::cos(yaw + turn / 8), std::sin(yaw + turn / 8)};
        m_heading = static_cast<int>(std::lround(yaw / headingStep));
      }

      void placeAtEyes(SDL_FPoint at, float z, float pitch)
      {
        m_isFirstPerson = true;
        m_eye = at;
        m_z = z;
        m_sin = std::sin(pitch);
        m_cos = std::cos(pitch);
      }

      void place(SDL_FPoint at, float z, const Orbit& orbit, const Physics::Grid& grid,
                 const ECS::Vision::Map* vision, const std::vector<pov_bridges::Span>& spans)
      {
        const bool inspect = orbit.m_focus != entt::null;
        const float offset = inspect ? 0.0f : 0.195f;
        const float maxAngle = turn * 0.25f + offset;
        const float angle = orbit.m_overhead ? maxAngle : std::min(orbit.m_look.m_elevation, maxAngle);
        const float lift = std::clamp((angle - 0.51f) / 1.06f, 0.0f, 1.0f);
        const float radius = orbit.m_distance * ((inspect ? 1.68f : 1.146f) + (inspect ? 0.57f : 1.7f) * lift * lift);
        const float distance = radius * std::cos(angle);
        m_eye = {at.x - distance * m_forward.x, at.y - distance * m_forward.y};
        float rise = radius * std::sin(angle);
        // Приподнимаем камеру, если линия до спины юнита пересекла бы склон.
        for (float fraction = 0.125f; fraction <= 1.0f; fraction += 0.125f)
        {
          const float x = at.x - distance * fraction * m_forward.x;
          const float y = at.y - distance * fraction * m_forward.y;
          const int tx = static_cast<int>(std::floor(x + 0.5f));
          const int ty = static_cast<int>(std::floor(y + 0.5f));
          if (!grid.InBounds(tx, ty) || !ECS::Vision::Explored(vision, Core::LocalPlayer(), tx, ty)) continue;
          const float ground = surfaceHeight(spans, grid, x, y);
          rise = std::max(rise, (ground - z) / fraction + 0.65f);
        }
        m_z = z + rise;
        // В зените диагональ кадра может быть длиннее обычной дальности обзора.
        m_terrainRange = std::max(range, static_cast<int>(std::ceil(std::max(distance + 11, rise * 1.35f + 7))));
        // Ступни юнита остаются чуть ниже центра при изменении дистанции.
        const float pitch = std::min(turn * 0.25f, std::atan2(rise, distance) - offset);
        m_sin = std::sin(pitch);
        m_cos = std::cos(pitch);
      }

      constexpr uint8_t relativeHeading(uint8_t heading) const
      {
        return static_cast<uint8_t>(heading - m_heading + 128);
      }

      constexpr Projection project(float x, float y, float z) const
      {
        const float d = depth(x, y);
        const float drop = m_z - z;
        const float scale = m_resolution.m_focal / std::max(0.1f, distance(x, y, z));
        return {{m_resolution.m_width * 0.5f + side(x, y) * scale,
                 m_resolution.m_height * 0.5f + (drop * m_cos - d * m_sin) * scale}, scale};
      }
    };

    // Описывает видимый участок земли или объект для сортировки по глубине.
    struct Item
    {
      float m_depth;
      float m_x;
      float m_y;
      entt::entity m_entity = entt::null;
      int m_bias = 0;
      entt::entity m_root = entt::null;
      int m_dx = 0;
      int m_dy = 0;
      int m_structure = -1;
      bool m_enableSmoothing = false;
    };

    constexpr Uint8 distanceAlpha(float depth)
    {
      constexpr float fadeLength = 7.0f;
      return static_cast<Uint8>(255 * std::clamp((range - depth) / fadeLength, 0.0f, 1.0f));
    }

    void drawSky(SDL_Renderer* renderer, const Camera& camera)
    {
      const SDL_Color blue{82, 136, 184, 255};
      const SDL_Color mist{204, 220, 218, 255};
      const SDL_Color dark{33, 45, 54, 255};
      const auto& size = camera.m_resolution;
      const float right = static_cast<float>(size.m_width);
      const float horizon = size.m_height * 0.5f - size.m_focal * camera.m_sin / std::max(0.3f, camera.m_cos);
      const float top = std::min(0.0f, horizon - 160.0f * size.m_scale);
      const float bottom = horizon + 130.0f * size.m_scale;
      const SDL_Vertex sky[] = {
        {{0, top}, blue, {}}, {{right, top}, blue, {}},
        {{0, horizon}, mist, {}}, {{right, horizon}, mist, {}},
        {{0, bottom}, dark, {}}, {{right, bottom}, dark, {}}};
      SDL_SetRenderDrawColor(renderer, dark.r, dark.g, dark.b, 255);
      SDL_RenderClear(renderer);
      constexpr int indices[] = {0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4};
      SDL_RenderGeometry(renderer, nullptr, sky, 6, indices, 12);
    }

    bool drawTile(SDL_Renderer* renderer, const Camera& camera, const Physics::Grid& grid,
                  const ECS::Vision::Map* vision, const Item& item, PovTerrain& terrain)
    {
      const int x = static_cast<int>(item.m_x);
      const int y = static_cast<int>(item.m_y);
      TerrainRenderer::TerrainTile art;
      if (!terrain.getTile(renderer, grid, x, y, art)) return false;
      if (!art.atlas) return true;
      int w = 0, h = 0;
      if (SDL_QueryTexture(art.atlas, nullptr, nullptr, &w, &h) != 0) return false;
      const float light = ECS::Vision::Visible(vision, Core::LocalPlayer(), x, y) ? 1.0f : 0.43f;
      // Берём ромб внутри кадра с отступом от прозрачной каймы.
      const float u = art.src.x + art.src.w * 0.5f;
      const float v = art.src.y + art.src.h * 0.5f;
      const float du = art.src.w * 0.5f - 2.0f;
      const float dv = art.src.h * 0.5f - 1.5f;
      auto corner = [&](int dx, int dy)
      {
        const float z = Ground::CornerLevel(grid, x + dx, y + dy) * Ground::kLevelPx / pixelsPerTile;
        const auto p = camera.project(item.m_x + dx - 0.5f, item.m_y + dy - 0.5f, z);
        const float shade = 0.94f + Ground::Light(grid, x + dx, y + dy) * 0.32f;
        const auto c = static_cast<Uint8>(255 * light * std::clamp(shade, 0.0f, 1.0f));
        const auto opacity = distanceAlpha(camera.depth(item.m_x + dx - 0.5f, item.m_y + dy - 0.5f)
                                           - (camera.m_terrainRange - range));
        return SDL_Vertex{p.m_point, {c, c, c, opacity},
                          {(u + (dx - dy) * du) / w, (v + (dx + dy - 1) * dv) / h}};
      };
      const SDL_Vertex tile[] = {corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)};
      constexpr int indices[] = {0, 1, 2, 0, 2, 3};
      return SDL_RenderGeometry(renderer, art.atlas, tile, 4, indices, 6) == 0;
    }

    bool farther(const Item& a, const Item& b)
    {
      if (a.m_depth != b.m_depth) return a.m_depth > b.m_depth;
      if (a.m_root != b.m_root) return a.m_root < b.m_root;
      if (a.m_dy != b.m_dy) return a.m_dy < b.m_dy;
      if (a.m_bias != b.m_bias) return a.m_bias < b.m_bias;
      return a.m_entity < b.m_entity;
    }

    bool drawTerrain(SDL_Renderer* renderer, const Camera& camera, const Physics::Grid& grid,
                     const ECS::Vision::Map* vision, std::vector<Item>& items, PovTerrain& terrain)
    {
      items.clear();
      const int cx = static_cast<int>(std::round(camera.m_eye.x));
      const int cy = static_cast<int>(std::round(camera.m_eye.y));
      // При взгляде с уровня глаз видимый край клетки может оказаться перед камерой, а центр позади неё.
      const float halfDepth = 0.5f * (std::abs(camera.m_forward.x) + std::abs(camera.m_forward.y)) * camera.m_cos;
      const float nearLimit = camera.m_isFirstPerson && camera.m_sin >= 0.0f ? 0.1f - halfDepth : 0.1f;
      for (int y = std::max(0, cy - camera.m_terrainRange); y <= std::min(grid.GetHeight() - 1, cy + camera.m_terrainRange); ++y)
      {
        for (int x = std::max(0, cx - camera.m_terrainRange); x <= std::min(grid.GetWidth() - 1, cx + camera.m_terrainRange); ++x)
        {
          const float d = camera.depth(x, y);
          if (d > camera.m_terrainRange || !ECS::Vision::Explored(vision, Core::LocalPlayer(), x, y)) continue;
          const float drop = camera.m_z - Ground::HeightPx(grid, x, y) / pixelsPerTile;
          const float dist = d * camera.m_cos + drop * camera.m_sin;
          if (dist < nearLimit || std::abs(camera.side(x, y)) > dist + 2.0f ||
              std::abs(drop * camera.m_cos - d * camera.m_sin) > dist * 0.56f + 2.0f) continue;

          items.push_back({d, static_cast<float>(x), static_cast<float>(y)});
        }
      }
      std::sort(items.begin(), items.end(), farther);
      for (const auto& item : items)
        if (!drawTile(renderer, camera, grid, vision, item, terrain)) return false;
      return true;
    }

    using Texture = std::unique_ptr<SDL_Texture, decltype(&SDL_DestroyTexture)>;

    // Слой общего спрайта с координатами относительно его точки привязки.
    struct Layer
    {
      uint32_t m_id;
      const HAL::GraphicAtlas* m_atlas;
      int m_frame;
      SDL_Rect m_rect;
      bool m_isMirrored;
    };

    // Собирает части постройки или корабля в один спрайт в исходном масштабе.
    struct Billboard
    {
      std::vector<Layer> m_layers;
      SDL_FRect m_dest{};
      Texture m_canvas{nullptr, SDL_DestroyTexture};
      int m_width = 0;
      int m_height = 0;

      void add(const components::Sprite& sprite, const components::SpritePiece& piece,
               int direction)
      {
        if (piece.slp_id < 0) return;
        const auto id = static_cast<uint32_t>(piece.slp_id);
        const auto* atlas = HAL::GraphicCache::Get().GetAtlas(id);
        if (!atlas) return;
        int frame = sprite.slp_frame;
        bool isMirrored = sprite.flip_h;
        if (direction >= 0)
        {
          const int angles = std::max(1, piece.angles);
          const int count = std::max(1, piece.frames_per_angle);
          int facet = Core::FixedMath::Facet(static_cast<uint8_t>(direction), angles);
          isMirrored = facet > angles / 2;
          if (isMirrored) facet = angles - facet;
          const int stored = static_cast<int>(atlas->frames.size()) / count;
          if (stored > 0) facet = std::min(facet, stored - 1);
          frame = facet * count + sprite.current_frame % count;
        }
        if (frame < 0 || static_cast<std::size_t>(frame) >= atlas->frames.size()) return;
        const auto& image = atlas->frames[frame];
        const auto& rect = image.rect;
        if (rect.w <= 0 || rect.h <= 0) return;
        const int ax = isMirrored ? rect.w - image.hotspot_x : image.hotspot_x;
        m_layers.push_back({id, atlas, frame,
          {piece.offset_x - ax, piece.offset_y - image.hotspot_y, rect.w, rect.h}, isMirrored});
      }

      bool compose(SDL_Renderer* renderer, int player, const SDL_Rect& bounds)
      {
        if (bounds.w > m_width || bounds.h > m_height)
        {
          const int w = std::max(bounds.w, m_width);
          const int h = std::max(bounds.h, m_height);
          Texture canvas{SDL_CreateTexture(renderer, SDL_PIXELFORMAT_ARGB8888, SDL_TEXTUREACCESS_TARGET, w, h),
                         SDL_DestroyTexture};
          if (!canvas || SDL_SetTextureBlendMode(canvas.get(), SDL_BLENDMODE_BLEND) != 0) return false;
          m_canvas = std::move(canvas);
          m_width = w;
          m_height = h;
        }
        auto* previous = SDL_GetRenderTarget(renderer);
        if (SDL_SetRenderTarget(renderer, m_canvas.get()) != 0) return false;
        SDL_SetRenderDrawColor(renderer, 0, 0, 0, 0);
        bool isOk = SDL_RenderClear(renderer) == 0;
        for (const auto& layer : m_layers)
        {
          const auto art = HAL::GraphicCache::Get().Art(layer.m_id, player);
          const auto& rect = layer.m_atlas->frames[layer.m_frame].rect;
          auto* page = art.PageOf(rect);
          if (!page) continue;
          const auto src = art.On(rect);
          auto dst = layer.m_rect;
          dst.x -= bounds.x;
          dst.y -= bounds.y;
          if (SDL_RenderCopyEx(renderer, page, &src, &dst, 0, nullptr,
                               layer.m_isMirrored ? SDL_FLIP_HORIZONTAL : SDL_FLIP_NONE) != 0)
          {
            isOk = false;
            break;
          }
        }
        return SDL_SetRenderTarget(renderer, previous) == 0 && isOk;
      }

      // Прицел попадает только в непрозрачные пиксели. Пустоты между слоями пропускают его.
      bool covers(int x, int y) const
      {
        for (const auto& layer : m_layers)
        {
          const auto& r = layer.m_rect;
          const int px = x - r.x;
          if (layer.m_atlas->Covers(layer.m_frame, layer.m_isMirrored ? r.w - 1 - px : px, y - r.y))
            return true;
        }
        return false;
      }

      bool draw(SDL_Renderer* renderer, const PovResolution& size, const Projection& anchor, const Item& item, int player,
                bool isFogged, bool isForeground, entt::entity& hit)
      {
        m_dest = {};
        if (m_layers.empty()) return true;
        SDL_Rect bounds = m_layers.front().m_rect;
        for (const auto& layer : m_layers) SDL_UnionRect(&bounds, &layer.m_rect, &bounds);
        const float scale = anchor.m_scale / pixelsPerTile;
        const SDL_FRect dest{anchor.m_point.x + bounds.x * scale, anchor.m_point.y + bounds.y * scale,
                             bounds.w * scale, bounds.h * scale};
        if (dest.x >= size.m_width || dest.y >= size.m_height || dest.x + dest.w <= 0 || dest.y + dest.h <= 0)
          return true;
        SDL_Texture* texture = nullptr;
        SDL_Rect src{0, 0, bounds.w, bounds.h};
        SDL_RendererFlip flip = SDL_FLIP_NONE;
        if (m_layers.size() > 1)
        {
          if (!compose(renderer, player, bounds)) return false;
          texture = m_canvas.get();
        }
        else
        {
          const auto& layer = m_layers.front();
          const auto art = HAL::GraphicCache::Get().Art(layer.m_id, player);
          const auto& rect = layer.m_atlas->frames[layer.m_frame].rect;
          texture = art.PageOf(rect);
          if (!texture) return true;
          src = art.On(rect);
          if (layer.m_isMirrored) flip = SDL_FLIP_HORIZONTAL;
        }
        const float cx = size.m_width * 0.5f;
        const float margin = 50 * size.m_scale;
        const bool isBlocking = isForeground && dest.x < cx + margin && dest.x + dest.w > cx - margin &&
                                dest.y < size.m_height * 0.8f && dest.y + dest.h > size.m_height * 0.4f;
        const Uint8 opacity = isBlocking ? 64 : distanceAlpha(item.m_depth);

        // Атлас общий с картой. Выполняем отложенные команды SDL до каждой смены фильтра.
        SDL_ScaleMode previousMode = SDL_ScaleModeNearest;
        const bool needSmoothing = item.m_enableSmoothing && scale > 1.0f;
        if (needSmoothing && SDL_GetTextureScaleMode(texture, &previousMode) != 0) return false;
        const bool needFilterChange = needSmoothing && previousMode != SDL_ScaleModeLinear;
        if (needFilterChange && (SDL_RenderFlush(renderer) != 0 ||
            SDL_SetTextureScaleMode(texture, SDL_ScaleModeLinear) != 0)) return false;

        if (opacity) m_dest = dest;
        if (opacity < 255) SDL_SetTextureAlphaMod(texture, opacity);
        if (isFogged) SDL_SetTextureColorMod(texture, 112, 119, 125);
        const int status = SDL_RenderCopyExF(renderer, texture, &src, &dest, 0.0, nullptr, flip);
        if (isFogged) SDL_SetTextureColorMod(texture, 255, 255, 255);
        if (opacity < 255) SDL_SetTextureAlphaMod(texture, 255);
        if (needFilterChange)
        {
          const int flushStatus = SDL_RenderFlush(renderer);
          if (SDL_SetTextureScaleMode(texture, previousMode) != 0 || flushStatus != 0) return false;
        }
        if (!isForeground && !isFogged && opacity > 0 &&
            covers(static_cast<int>(std::floor((cx - anchor.m_point.x) / scale)),
                   static_cast<int>(std::floor((size.m_height / 2 - anchor.m_point.y) / scale))))
          hit = item.m_root;
        return status == 0;
      }
    };

    void drawShadow(SDL_Renderer* renderer, const Projection& ground)
    {
      constexpr int sides = 24;
      SDL_Vertex vertices[sides + 1];
      int indices[sides * 3];
      vertices[sides] = {ground.m_point, {13, 18, 23, 155}, {}};
      for (int i = 0; i < sides; ++i)
      {
        const float angle = i * turn / sides;
        const float r = ground.m_scale * 0.42f;
        vertices[i] = {{ground.m_point.x + r * std::cos(angle),
                        ground.m_point.y + r * 0.42f * std::sin(angle)}, {13, 18, 23, 0}, {}};
        indices[3 * i] = sides;
        indices[3 * i + 1] = i;
        indices[3 * i + 2] = (i + 1) % sides;
      }
      SDL_RenderGeometry(renderer, nullptr, vertices, sides + 1, indices, sides * 3);
    }

    // Экранная метка хранит положение относительно юнита в осях камеры.
    struct UnitMark
    {
      entt::entity m_unit;
      SDL_Point m_top;
      int m_height;
      float m_side, m_ahead;
      int m_hp, m_maxHp;
      bool m_isOurs;
      unsigned m_covered = 0;
      SDL_Rect m_badge{};
    };

    // Для каждого окна используем только видимые объекты последнего кадра.
    struct Targets
    {
      std::vector<UnitMark> m_marks;
      std::vector<entt::entity> m_choices;
      std::size_t m_page = 0;
      bool m_showHealth = false;
      bool m_alt = false;
      SDL_FPoint m_click{-1, -1};
      entt::entity m_clicked = entt::null;

      void clear()
      {
        m_marks.clear();
        m_choices.clear();
        m_page = 0;
        m_click = {-1, -1};
        m_clicked = entt::null;
      }

      // Ближний непрозрачный объект перекрывает щелчок и метки дальних юнитов.
      template<class Covers>
      void occlude(Covers covers, bool opaque, SDL_Point click)
      {
        if (click.x >= 0 && covers(click.x, click.y)) m_clicked = entt::null;
        if (!opaque) return;
        for (auto& mark : m_marks)
          for (int i = 0; i < 3; ++i)
            if (covers(mark.m_top.x, mark.m_top.y + mark.m_height * (i + 1) / 4))
              mark.m_covered |= 1u << i;
      }

      entt::entity number(std::size_t index) const
      {
        const auto slot = m_page * 9 + index;
        return slot < m_choices.size() ? m_choices[slot] : entt::null;
      }

      entt::entity neighbour(SDL_Scancode key, bool farthest) const
      {
        float best = -1;
        entt::entity result = entt::null;
        for (const auto& mark : m_marks)
        {
          if (!mark.m_isOurs) continue;
          float score = std::hypot(mark.m_side, mark.m_ahead);
          if (key == SDL_SCANCODE_TAB)
            score = farthest ? score : 1 / (1 + score);
          else
          {
            const float along = key == SDL_SCANCODE_UP ? mark.m_ahead :
                                key == SDL_SCANCODE_DOWN ? -mark.m_ahead :
                                key == SDL_SCANCODE_LEFT ? -mark.m_side : mark.m_side;
            if (along <= 0.001f) continue;
            // При одинаковом расстоянии предпочитаем цель ближе к выбранной оси.
            score = along / (score * (1 + score));
          }
          if (score > best)
          {
            best = score;
            result = mark.m_unit;
          }
        }
        return result;
      }

      void draw(SDL_Renderer* renderer, bool isRussian, float scale)
      {
        m_marks.erase(std::remove_if(m_marks.begin(), m_marks.end(),
          [](const UnitMark& mark) { return mark.m_covered == 7; }), m_marks.end());
        m_choices.clear();
        for (const auto& mark : m_marks)
          if (mark.m_isOurs) m_choices.push_back(mark.m_unit);
        std::sort(m_choices.begin(), m_choices.end());
        if (m_page * 9 >= m_choices.size()) m_page = 0;
        if (m_alt)
        {
          std::string tip = isRussian ? "Alt + 1–9   Выбрать" : "Alt + 1–9   Select";
          if (m_choices.size() > 9)
            tip += "     Alt + 0   " + std::to_string(m_page + 1) + "/" + std::to_string((m_choices.size() + 8) / 9);
          Text::DrawOutlined(renderer, Text::kGeorgia9B, (width - Text::Width(Text::kGeorgia9B, tip)) / 2,
                             10, tip, {255, 225, 152, 255}, {25, 24, 22, 255});
        }
        for (auto& mark : m_marks)
        {
          const int x = std::clamp(static_cast<int>(mark.m_top.x / scale), 23, width - 23);
          const int y = std::clamp(static_cast<int>(mark.m_top.y / scale) - 10, 53, height - 36);
          if (m_showHealth)
          {
            SDL_Rect bar{x - 21, y, 42, 7};
            SDL_SetRenderDrawColor(renderer, 24, 20, 17, 255);
            SDL_RenderFillRect(renderer, &bar);
            const float hp = std::min(1.0f, static_cast<float>(mark.m_hp) / mark.m_maxHp);
            bar = {x - 20, y + 1, std::max(1, static_cast<int>(hp * 40)), 5};
            SDL_SetRenderDrawColor(renderer, hp > 0.5f ? 88 : 247, hp > 0.5f ? 217 : hp > 0.25f ? 184 : 75, 64, 255);
            SDL_RenderFillRect(renderer, &bar);
          }
          if (!m_alt || !mark.m_isOurs) continue;
          const auto index = std::lower_bound(m_choices.begin(), m_choices.end(), mark.m_unit) - m_choices.begin();
          if (static_cast<std::size_t>(index / 9) != m_page) continue;
          const auto digit = std::to_string(1 + index % 9);
          mark.m_badge = {x - 11, y - (m_showHealth ? 24 : 16), 22, 22};
          SDL_SetRenderDrawColor(renderer, 26, 46, 77, 255);
          SDL_RenderFillRect(renderer, &mark.m_badge);
          SDL_SetRenderDrawColor(renderer, 255, 221, 142, 255);
          SDL_RenderDrawRect(renderer, &mark.m_badge);
          Text::Draw(renderer, Text::kGeorgia10B, x - Text::Width(Text::kGeorgia10B, digit) / 2,
                     mark.m_badge.y + 3, digit, {255, 244, 210, 255});
        }
      }
    };

    // Параметры одного кадра. Объекты игры читаются и за пределами основного экрана.
    struct Scene
    {
      const entt::registry& m_registry;
      const Physics::Grid& m_grid;
      const Camera& m_camera;
      entt::entity m_unit;
      float m_alpha;
      bool m_anchorBuildings;
      const std::vector<pov_bridges::Span>& m_spans;
      BuildingSprites& m_buildings;
      PovSilhouette& m_subject;
      SDL_Point m_pick;
      entt::entity& m_picked;
      entt::entity m_focus;
      float m_focusDepth;
      Verify::PovTour& m_tour;
      Uint64 m_animationMs;
      Targets& m_targets;
      int m_driverHeading;
      SDL_Point m_click = framePoint(m_targets.m_click, m_camera.m_resolution);

      bool drawBuilding(SDL_Renderer* renderer, const Item& item, int player, float ground, const Projection& anchor,
                        bool isFogged, bool isForeground, entt::entity& hit) const
      {
        const auto team = HAL::GraphicCache::Get().GetPlayerColor(player);
        const auto* building = isFogged ? nullptr : m_registry.try_get<components::Building>(item.m_root);
        const auto* gate = isFogged ? nullptr : m_registry.try_get<components::Gate>(item.m_root);
        const bool isWall = ECS::Walls::IsWall(item.m_structure);
        const bool isBarrier = isWall || ECS::Walls::IsGate(item.m_structure);
        const bool blocks = isForeground && !isBarrier && !pov_bridges::isBridge(item.m_structure) &&
                            std::abs(m_camera.side(item.m_x, item.m_y)) <
                            0.52f * ECS::Buildings::FootprintTiles(item.m_structure) + 0.35f;
        const Uint8 opacity = item.m_root == m_focus ? 255 : blocks ? 64 : distanceAlpha(item.m_depth);
        if (opacity == 0) return true;
        const int piece = isWall ? wallPiece(m_registry, item.m_entity, item.m_root) : 0;
        const auto maker = building && !isBarrier ? ECS::Players::RulesPlayer(m_registry, item.m_root) : player;
        const int artId = building ? ECS::Players::ArtOf(m_registry, maker, item.m_structure) : item.m_structure;
        const bool site = building && building->state == components::BuildingState::UnderConstruction;
        const BuildingPose pose{artId, piece, item.m_x, item.m_y, ground, {team.r, team.g, team.b, 255},
                                opacity, isFogged, site, gate && gate->open, m_animationMs,
                                site ? 0u : buildingVariant(m_registry, isFogged ? item.m_entity : item.m_root, player, isBarrier)};
        const auto* subject = isBarrier && isForeground ? &m_subject : nullptr;
        if (!m_buildings.draw(renderer, m_camera, pose, m_camera.m_allowCache, subject)) return false;
        m_targets.occlude([&](int x, int y) { return m_buildings.covers(x, y); }, opacity == 255, m_click);
        if (item.m_root == m_focus && m_tour.active()) m_tour.drawn(artId);
        if (m_buildings.covers(m_pick.x, m_pick.y)) m_picked = isFogged ? entt::null : item.m_root;
        const auto& size = m_camera.m_resolution;
        if (!isForeground && m_buildings.covers(size.m_width / 2, size.m_height / 2))
          hit = isFogged ? entt::null : item.m_root;

        UnitOverlay overlay;
        if (isFogged || !overlay.resolve(m_registry, item.m_root, m_alpha)) return true;
        int index = 0;
        const float scale = anchor.m_scale / pixelsPerTile;
        bool ok = true;
        overlay.forEachFrame(SDL_GetTicks(), [&](uint32_t id, int frame, int ox, int)
        {
          const auto& pic = HAL::GraphicCache::Get().GetAtlas(id)->frames[frame];
          const auto art = HAL::GraphicCache::Get().Art(id, player);
          auto* page = art.PageOf(pic.rect);
          if (!page) return;
          const auto src = art.On(pic.rect);
          const auto p = m_buildings.attachment(index++);
          const SDL_FRect dest{p.x + (ox * 0.18f - pic.hotspot_x) * scale, p.y - pic.hotspot_y * scale,
                              pic.rect.w * scale, pic.rect.h * scale};
          if (opacity < 255) SDL_SetTextureAlphaMod(page, opacity);
          if (SDL_RenderCopyF(renderer, page, &src, &dest) != 0) ok = false;
          if (opacity < 255) SDL_SetTextureAlphaMod(page, 255);
        });
        return ok;
      }

      bool drawCliffs(SDL_Renderer* renderer, pov_cliffs::Layer& layer) const
      {
        auto& cliffs = layer.m_pieces;
        // При взгляде вдоль нормали к обрыву глубины соседних секций совпадают.
        // Ближняя к камере секция должна закрывать дальнюю и на таком стыке.
        std::sort(cliffs.begin(), cliffs.end(), [](const auto& a, const auto& b)
        {
          return a.m_distanceSquared > b.m_distanceSquared;
        });
        const auto* vision = ECS::Vision::MapOf(m_registry);
        const auto player = Core::LocalPlayer();
        auto project = [&](SDL_FPoint p, float rise, SDL_Color color)
        {
          const int x = static_cast<int>(std::floor(p.x + 0.5f));
          const int y = static_cast<int>(std::floor(p.y + 0.5f));
          const float ground = Ground::HeightPx(m_grid, p.x, p.y) / pixelsPerTile;
          const float depth = m_camera.depth(p.x, p.y);
          const auto opacity = distanceAlpha(depth - (m_camera.m_terrainRange - range));
          color.a = static_cast<Uint8>(color.a * opacity / 255);
          if (!ECS::Vision::Visible(vision, player, x, y))
          {
            if (!ECS::Vision::Explored(vision, player, x, y)) color.a = 0;
            color.r = static_cast<Uint8>(color.r * 0.43f);
            color.g = static_cast<Uint8>(color.g * 0.43f);
            color.b = static_cast<Uint8>(color.b * 0.43f);
          }
          const float z = ground + rise;
          return pov_cliffs::Vertex{{m_camera.project(p.x, p.y, z).m_point, color, {}},
                                    m_camera.distance(p.x, p.y, z)};
        };
        for (const auto& cliff : cliffs)
          if (!pov_cliffs::draw(renderer, layer, cliff, project)) return false;
        return true;
      }

      bool drawObjects(SDL_Renderer* renderer, std::vector<Item>& items, pov_cliffs::Layer& cliffLayer,
                       Billboard& object, entt::entity& hit) const
      {
        items.clear();
        m_subject.m_bounds = {};
        bool hasBarrier = false;
        auto& cliffs = cliffLayer.m_pieces;
        cliffs.clear();
        m_targets.m_marks.clear();
        m_targets.m_clicked = entt::null;
        const auto player = Core::LocalPlayer();
        // Для 3D важна сама постройка. У некоторых стен нет базового слоя в наборе SLP цивилизации.
        const auto view = m_registry.view<const components::Transform>();
        view.each([&](entt::entity entity, const auto& transform)
        {
          if (m_camera.m_isFirstPerson && entity == m_unit) return;
          const auto* sprite = m_registry.try_get<components::Sprite>(entity);
          if (sprite && sprite->is_shadow) return;
          if (!sprite && (!m_anchorBuildings || !m_registry.all_of<components::Identity>(entity) ||
              m_registry.any_of<components::Dying, components::Corpse>(entity))) return;
          const auto at = position(transform, m_alpha);
          if (std::abs(at.x - m_camera.m_eye.x) > range + 4 ||
              std::abs(at.y - m_camera.m_eye.y) > range + 4) return;
          if (!ECS::Vision::Shows(m_registry, player, entity)) return;
          entt::entity root = entity;
          auto origin = at;
          const auto* memory = m_registry.try_get<components::Doppelganger>(entity);
          if (memory)
          {
            root = memory->source;
            origin = {memory->origin.x.ToFloat(), memory->origin.y.ToFloat()};
          }
          else if (const auto* part = m_registry.try_get<components::PartOf>(entity))
          {
            root = part->building;
            if (!m_registry.valid(root) || !m_registry.all_of<components::Transform>(root)) return;
            origin = position(m_registry.get<components::Transform>(root), m_alpha);
          }
          const auto* identity = memory ? nullptr : m_registry.try_get<components::Identity>(root);
          const int id = memory ? memory->unit_id : identity ? identity->unit_id : -1;
          const auto* rules = id < 0 ? nullptr : Core::Rules::Unit(id);
          const bool isBuilding = rules && Core::Rules::IsBuilding(*rules);
          if (!sprite && (!isBuilding || rules->stack_unit >= 0 || rules->cls == 11 ||
              rules->cls == 51 || rules->cls == 54 || (rules->head_unit >= 0 && !rules->annex_count))) return;
          if (sprite && rules && rules->cls == pov_cliffs::unitClass)
          {
            const auto* piece = Core::Cliffs::PieceDrawn(id, sprite->slp_frame);
            if (!piece) return;
            const float depth = m_camera.depth(at.x, at.y);
            const float side = m_camera.side(at.x, at.y);
            const float drop = m_camera.m_z - Ground::HeightPx(m_grid, at.x, at.y) / pixelsPerTile;
            const float dist = depth * m_camera.m_cos + drop * m_camera.m_sin;
            // При близком обзоре центр секции может быть за камерой, а край ещё виден.
            if (dist < -2.5f || depth > m_camera.m_terrainRange + 2.5f || std::abs(side) > dist + 4.0f ||
                std::abs(drop * m_camera.m_cos - depth * m_camera.m_sin) > dist * 0.56f + 4.0f) return;
            cliffs.push_back({piece, at, depth * depth + side * side,
                              static_cast<uint32_t>(sprite->slp_id), sprite->slp_frame});
            return;
          }
          if (sprite && !isBuilding && !memory && entity != m_unit && EntityRenderer::OnGround(sprite->slp_id)) return;
          const bool isGate = m_anchorBuildings && isBuilding && ECS::Walls::IsGate(id);
          SDL_FPoint offset{};
          if (isGate) offset = gateOffset(id);
          else if (isBuilding && !memory) EntityRenderer::ArtOffset(m_registry, root, offset.x, offset.y);
          const float x = origin.x + offset.x, y = origin.y + offset.y;
          const float depth = m_camera.depth(x, y);
          const float dist = m_camera.distance(x, y, Ground::HeightPx(m_grid, x, y) / pixelsPerTile);
          const bool isBridge = m_anchorBuildings && pov_bridges::isBridge(id);
          // У арки или стены центр может остаться за камерой раньше видимых граней.
          const bool isWall = m_anchorBuildings && isBuilding && ECS::Walls::IsWall(id);
          const float nearLimit = isGate ? -3.0f : isBridge ? -2.0f : isWall ? -1.0f : 0.45f;
          if (dist < nearLimit || depth > range ||
              std::abs(m_camera.side(x, y)) > dist + 4.0f) return;
          if (isWall || isGate) hasBarrier = true;

          // Смещения в исходной изометрии нужны только для плоского варианта.
          const float dx = at.x - origin.x, dy = at.y - origin.y;
          const int px = static_cast<int>(std::lround((dx - dy) * Core::IsometricMath::TILE_WIDTH / 2));
          const int py = static_cast<int>(std::lround((dx + dy) * Core::IsometricMath::TILE_HEIGHT / 2));
          const bool enableSmoothing = m_camera.m_isFirstPerson && !isBuilding && !memory &&
                                       m_registry.all_of<components::Animation>(entity);
          items.push_back({depth, x, y, entity, sprite ? sprite->sort_bias : 0, root, px, py,
                           isBuilding ? id : -1, enableSmoothing});
        });
        if (!cliffs.empty() && !drawCliffs(renderer, cliffLayer)) return false;
        // Настил лежит под юнитами. Стены и ворота перекрывают юнитов в общем
        // порядке. При равной глубине секций ближняя должна закрывать торец дальней.
        if (m_anchorBuildings)
        {
          const auto objects = std::partition(items.begin(), items.end(), [](const Item& item)
          {
            return pov_bridges::isBridge(item.m_structure);
          });
          const auto distanceSquared = [&](const Item& item)
          {
            const float dx = item.m_x - m_camera.m_eye.x, dy = item.m_y - m_camera.m_eye.y;
            return dx * dx + dy * dy;
          };
          const auto byDistance = [&](const Item& a, const Item& b)
          {
            const float da = distanceSquared(a), db = distanceSquared(b);
            return da != db ? da > db : farther(a, b);
          };
          std::sort(items.begin(), objects, byDistance);
          std::sort(objects, items.end(), byDistance);
        }
        else std::sort(items.begin(), items.end(), farther);
        const auto at = position(m_registry.get<components::Transform>(m_unit), m_alpha);
        const float subjectDepth = m_camera.depth(at.x, at.y);
        for (std::size_t i = 0; i < items.size();)
        {
          const auto& item = items[i];
          const auto entity = item.m_entity;
          const bool hasDeck = !m_spans.empty() && item.m_structure < 0 && isLandUnit(m_registry, m_grid, entity);
          const float ground = hasDeck ? surfaceHeight(m_spans, m_grid, item.m_x, item.m_y) :
                                         Ground::HeightPx(m_grid, item.m_x, item.m_y) / pixelsPerTile;
          if (entity == m_unit) drawShadow(renderer, m_camera.project(item.m_x, item.m_y, ground));
          const auto* sprite = m_registry.try_get<components::Sprite>(entity);
          const auto projected = m_camera.project(item.m_x, item.m_y, ground + (sprite ? sprite->lift_px / pixelsPerTile : 0));
          const auto* memory = m_registry.try_get<components::Doppelganger>(entity);
          const auto* owner = m_registry.try_get<components::Owner>(memory ? entity : item.m_root);
          const int colour = owner ? owner->player_id : (memory && memory->colour ? memory->colour : 1);
          const auto& pos = m_registry.get<components::Transform>(item.m_entity).position;
          const bool isFogged = memory || !ECS::Vision::Visible(m_registry, player, Physics::TileOf(pos.x),
                                                               Physics::TileOf(pos.y));
          const int structure = item.m_structure;
          const bool foreground = m_camera.m_cos > 0.35f && (m_focus == entt::null ? item.m_depth < subjectDepth :
                                  item.m_root != m_focus && item.m_depth < m_focusDepth);
          if (m_anchorBuildings && structure >= 0)
          {
            do ++i; while (i < items.size() && items[i].m_root == item.m_root);
            if (!drawBuilding(renderer, item, colour, ground, projected, isFogged, foreground, hit)) return false;
            continue;
          }
          object.m_layers.clear();
          do
          {
            const auto& part = items[i++];
            const auto& layer = m_registry.get<components::Sprite>(part.m_entity);
            const int heading = item.m_root == m_unit && m_driverHeading >= 0 ? m_driverHeading : layer.heading;
            const int facing = structure >= 0 ? heading : m_camera.relativeHeading(static_cast<uint8_t>(heading));
            if (const auto* parts = m_registry.try_get<components::SpritePieces>(part.m_entity))
            {
              for (int p = 0; p < parts->count; ++p)
              {
                auto piece = parts->piece[p];
                piece.offset_x += part.m_dx;
                piece.offset_y += part.m_dy;
                object.add(layer, piece, facing);
              }
            }
            else
            {
              object.add(layer, {layer.slp_id, layer.frames_per_angle, layer.angles, part.m_dx, part.m_dy},
                         layer.is_file_sprite ? facing : -1);
            }
          }
          while (i < items.size() && items[i].m_root == item.m_root);

          UnitOverlay overlay;
          if (!isFogged && overlay.resolve(m_registry, item.m_root, m_alpha))
          {
            const float dx = overlay.m_x - item.m_x, dy = overlay.m_y - item.m_y;
            const int px = static_cast<int>(std::lround((dx - dy) * Core::IsometricMath::TILE_WIDTH / 2));
            const int py = static_cast<int>(std::lround((dx + dy) * Core::IsometricMath::TILE_HEIGHT / 2));
            overlay.forEachFrame(SDL_GetTicks(), [&](uint32_t id, int frame, int ox, int oy)
            {
              const auto* atlas = HAL::GraphicCache::Get().GetAtlas(id);
              const auto& pic = atlas->frames[frame];
              object.m_layers.push_back({id, atlas, frame,
                {px + ox - pic.hotspot_x, py + oy - pic.hotspot_y, pic.rect.w, pic.rect.h}, false});
            });
          }

          entt::entity skip = entt::null;
          if (!object.draw(renderer, m_camera.m_resolution, projected, item, colour, isFogged, foreground,
                           item.m_root == m_unit ? skip : hit)) return false;
          const auto& box = object.m_dest;
          if (box.w <= 0 || box.h <= 0) continue;
          auto covers = [&](int x, int y)
          {
            if (x < box.x || y < box.y || x >= box.x + box.w || y >= box.y + box.h) return false;
            const float scale = pixelsPerTile / projected.m_scale;
            return object.covers(static_cast<int>(std::floor((x - projected.m_point.x) * scale)),
                                 static_cast<int>(std::floor((y - projected.m_point.y) * scale)));
          };
          // Прозрачность стены ограничена силуэтом сопровождаемого юнита.
          if (hasBarrier && item.m_root == m_unit && m_focus == entt::null)
          {
            const auto& size = m_camera.m_resolution;
            const int left = std::max(0, static_cast<int>(std::floor(box.x)));
            const int top = std::max(0, static_cast<int>(std::floor(box.y)));
            const int right = std::min(size.m_width, static_cast<int>(std::ceil(box.x + box.w)));
            const int bottom = std::min(size.m_height, static_cast<int>(std::ceil(box.y + box.h)));
            auto& rect = m_subject.m_bounds;
            rect = {left, top, std::max(0, right - left), std::max(0, bottom - top)};
            m_subject.m_mask.resize(static_cast<std::size_t>(rect.w) * rect.h);
            for (int y = top; y < bottom; ++y)
              for (int x = left; x < right; ++x)
                m_subject.m_mask[(y - top) * rect.w + x - left] = covers(x, y);
          }
          m_targets.occlude(covers, !foreground, m_click);
          if (structure >= 0 || isFogged || !owner || owner->player_id == Core::PLAYER_GAIA ||
              m_registry.any_of<components::Dying, components::Corpse>(item.m_root)) continue;
          const auto* health = m_registry.try_get<components::Health>(item.m_root);
          if (!health || health->current_hp <= 0 || health->max_hp <= 0) continue;
          const bool ours = item.m_root != m_unit && canFollow(m_registry, item.m_root);
          if (ours && m_click.x >= 0 && covers(m_click.x, m_click.y))
            m_targets.m_clicked = item.m_root;
          const float dx = item.m_x - at.x, dy = item.m_y - at.y;
          const auto dir = m_camera.m_forward;
          m_targets.m_marks.push_back({item.m_root,
            {static_cast<int>(box.x + box.w / 2), static_cast<int>(box.y)}, static_cast<int>(box.h),
            dy * dir.x - dx * dir.y, dx * dir.x + dy * dir.y,
            health->current_hp, health->max_hp, ours});
        }
        return true;
      }
    };
  }

  // Окна одного разрешения последовательно рисуют в общие буферы основного рендерера.
  struct UnitCamera::Frame
  {
    const PovResolution m_resolution;
    Texture m_target{nullptr, SDL_DestroyTexture};
    std::unique_ptr<SDL_Surface, decltype(&SDL_FreeSurface)> m_pixels{nullptr, SDL_FreeSurface};
    BuildingSprites m_buildings;
    PovSilhouette m_subject;

    explicit Frame(PovResolution resolution) : m_resolution(resolution)
    {
    }

    bool create(SDL_Renderer* renderer)
    {
      constexpr auto format = SDL_PIXELFORMAT_ARGB8888;
      const int w = m_resolution.m_width;
      const int h = m_resolution.m_height;
      m_target.reset(SDL_CreateTexture(renderer, format, SDL_TEXTUREACCESS_TARGET, w, h));
      if (!m_target) return false;
      m_pixels.reset(SDL_CreateRGBSurfaceWithFormat(0, w, h, 32, format));
      return m_pixels && SDL_SetSurfaceBlendMode(m_pixels.get(), SDL_BLENDMODE_NONE) == 0;
    }
  };

  // Владеет ресурсами дополнительного окна и хранит настройки наблюдения и ввода.
  struct UnitCamera::View
  {
    std::unique_ptr<SDL_Window, decltype(&SDL_DestroyWindow)> m_window{nullptr, SDL_DestroyWindow};
    Core::UnitControl m_control;
    bool m_isReady = false;
    std::vector<Item> m_items;
    std::vector<pov_bridges::Span> m_spans;
    std::optional<PovProjection> m_previousCamera;
    pov_cliffs::Layer m_cliffs;
    Billboard m_object;
#ifdef _WIN32
    std::unique_ptr<pov_output::Output> m_output;
    bool m_isDirect = false;

    // Окно с флагом OpenGL нельзя смешивать с поверхностью SDL.
    // При сбое меняем только окно, сохраняя юнита, ракурс и управление.
    bool useSurface()
    {
      SDL_LogWarn(SDL_LOG_CATEGORY_RENDER, "POV: reverting to SDL surface: %s", SDL_GetError());
      m_output.reset();
      if (m_isDirect)
      {
        int x = 0, y = 0, w = 0, h = 0;
        auto* old = m_window.get();
        SDL_GetWindowPosition(old, &x, &y);
        SDL_GetWindowSize(old, &w, &h);
        const auto flags = SDL_GetWindowFlags(old);
        auto* window = SDL_CreateWindow(SDL_GetWindowTitle(old), x, y, w, h,
                                        SDL_WINDOW_HIDDEN | SDL_WINDOW_RESIZABLE);
        if (!window) return false;
        SDL_SetWindowMinimumSize(window, width / 2, height / 2);
        m_window.reset(window);
        SDL_ShowWindow(window);
        if (flags & SDL_WINDOW_MAXIMIZED) SDL_MaximizeWindow(window);
        m_isDirect = false;
      }
      return true;
    }
#endif
    Verify::PovTour m_tour;
    entt::entity m_lastFocus = entt::null;
    SDL_FPoint m_pick{-1, -1};
    entt::entity m_hit = entt::null;
    Orbit m_orbit;
    std::optional<Look> m_firstPerson;
    float m_cliffTilt = 0.0f;
    entt::entity m_unit = entt::null;
    bool m_isPinned = false;
    bool m_anchorBuildings = true;
    Targets m_targets;
    bool m_isLooking = false;
    SDL_Point m_dragStart{};
    Look m_startLook;
    Uint32 m_lookStartMs = 0;
    bool m_manualHeading = false;
    uint8_t m_lastHeading = 0;

    Look& look()
    {
      return m_firstPerson ? *m_firstPerson : m_orbit.m_look;
    }

    void changeView(SDL_Scancode key)
    {
      if (m_tour.active()) return;
      m_isLooking = false;
      m_pick = {-1, -1};
      m_hit = entt::null;
      m_targets.clear();
      if (key == SDL_SCANCODE_T)
      {
        m_orbit.m_overhead = m_firstPerson || !m_orbit.m_overhead;
        m_firstPerson.reset();
      }
      else if (m_firstPerson) m_firstPerson.reset();
      else m_firstPerson.emplace();
    }

    bool lookAt(int x, int y)
    {
      const int dx = x - m_dragStart.x, dy = y - m_dragStart.y;
      // При потере указателя Windows может передать начало клиентской области.
      if ((x == 0 && y == 0) || (std::abs(dx) < 4 && std::abs(dy) < 4)) return false;
      int w, h;
      SDL_GetWindowSize(m_window.get(), &w, &h);
      const float scale = std::min(float(w) / width, float(h) / height);
      if (scale <= 0) return false;
      // Смещение от места нажатия устойчиво к потере промежуточных событий SDL.
      auto& angles = look();
      // Из глаз поворачиваем взгляд вслед за мышью, снаружи перемещаем камеру по орбите.
      const float yaw = dx * 0.00625f / scale;
      angles.m_offset = std::remainder(m_startLook.m_offset + (m_firstPerson ? yaw : -yaw), turn);
      const float elevation = m_startLook.m_elevation + dy * 0.003125f / scale;
      if (m_firstPerson)
      {
        constexpr float limit = turn / 6;
        angles.m_elevation = std::clamp(elevation, -limit, limit);
      }
      else if (!m_orbit.m_overhead)
      {
        const float limit = turn * 0.25f + (m_orbit.m_focus == entt::null ? 0.195f : 0.0f);
        angles.m_elevation = std::clamp(elevation, 0.22f, limit);
      }
      return true;
    }

    void selectUnit(const entt::registry& registry, entt::entity unit)
    {
      if (unit == m_unit || !canFollow(registry, unit) ||
          !ECS::Vision::Shows(registry, Core::LocalPlayer(), unit)) return;
      m_control.release();
      m_unit = unit;
      m_isReady = false;
      m_isPinned = true;
      m_hit = entt::null;
      m_targets.clear();
    }

    bool shortcut(const entt::registry& registry, const SDL_KeyboardEvent& event)
    {
      const auto code = event.keysym.scancode;
      auto& targets = m_targets;
      if (code == SDL_SCANCODE_LALT || code == SDL_SCANCODE_RALT)
      {
        targets.m_alt = event.type == SDL_KEYDOWN;
        if (!targets.m_alt) targets.m_page = 0;
        return true;
      }
      if (event.type != SDL_KEYDOWN || event.repeat) return false;
      if (code == SDL_SCANCODE_H) targets.m_showHealth = !targets.m_showHealth;
      else if (targets.m_alt && code == SDL_SCANCODE_0)
        targets.m_page = (targets.m_page + 1) % std::max<std::size_t>(1, (targets.m_choices.size() + 8) / 9);
      else if (targets.m_alt && code >= SDL_SCANCODE_1 && code <= SDL_SCANCODE_9)
        selectUnit(registry, targets.number(code - SDL_SCANCODE_1));
      else if (code == SDL_SCANCODE_TAB || ((event.keysym.mod & KMOD_CTRL) &&
               code >= SDL_SCANCODE_RIGHT && code <= SDL_SCANCODE_UP))
        selectUnit(registry, targets.neighbour(code, (event.keysym.mod & KMOD_SHIFT) != 0));
      else return false;
      return true;
    }
    float m_yaw = 0.0f;
    Uint64 m_lastDraw = 0;
    bool m_isBackground = false;

    bool render(SDL_Renderer* renderer, Frame& frame, PovTerrain& terrain, const ECS::Simulation& simulation,
                float alpha, float dt, bool isRussian)
    {
      const auto& size = frame.m_resolution;
      const auto& registry = simulation.GetRegistry();
      if (m_isPinned && !canFollow(registry, m_unit)) m_isPinned = false;
      const auto selected = m_isPinned ? m_unit : ECS::Selection::Commanded(registry, Core::LocalPlayer());
      if (!canFollow(registry, selected))
      {
        m_unit = entt::null;
        m_targets.clear();
        m_isReady = false;
        SDL_SetRenderDrawColor(renderer, 27, 40, 51, 255);
        SDL_RenderClear(renderer);
        if (SDL_RenderSetScale(renderer, size.m_scale, size.m_scale) != 0) return false;
        const std::string_view hint = isRussian ? "Выберите своего юнита в игре" : "Select your unit in the game";
        Text::Draw(renderer, Text::kGeorgia11B, (width - Text::Width(Text::kGeorgia11B, hint)) / 2,
                   height / 2 - 10, hint, {238, 224, 186, 255});
        m_hit = entt::null;
        return true;
      }

      const auto& sprite = registry.get<components::Sprite>(selected);
      const float desired = sprite.heading * headingStep;
      if (!m_isReady || m_unit != selected)
      {
        m_control.release();
        m_targets.clear();
        m_manualHeading = false;
        m_isReady = true;
        m_unit = selected;
        m_yaw = desired;
        m_cliffTilt = 0.0f;
        m_orbit.m_look.m_offset = 0.0f;
        if (m_firstPerson) m_firstPerson.emplace();
        m_orbit.m_focus = entt::null;
        m_pick = {-1, -1};
      }
      // Курс независим от обзора. На месте меняется направление POV,
      // а симуляция получает обычные приказы только при движении.
      if (m_control.isDriving())
      {
        constexpr float turnRate = turn / 3.6f;
        m_yaw = std::remainder(m_yaw + m_control.steering() * turnRate * std::min(dt, 0.1f), turn);
        m_manualHeading = true;
      }
      else if (sprite.heading != m_lastHeading) m_manualHeading = false;
      m_lastHeading = sprite.heading;
      if (!m_manualHeading && (m_firstPerson || m_orbit.m_focus == entt::null))
        m_yaw = std::remainder(m_yaw + std::remainder(desired - m_yaw, turn) * (1 - std::exp(-8 * dt)), turn);
      const auto& grid = Ground::SeenGrid(simulation);
      auto& building = m_orbit.m_focus;
      if (building != entt::null && (m_control.isDriving() || !registry.valid(building) ||
          !registry.all_of<components::Transform>(building) || !ECS::Vision::Shows(registry, Core::LocalPlayer(), building)))
        building = entt::null;
      if (m_tour.active())
      {
        building = m_tour.target(registry);
        m_orbit.m_look.m_offset = std::fmod(m_tour.angle(), 360.0f) * turn / 360.0f - m_yaw;
        m_orbit.m_overhead = m_tour.video() ? m_tour.rise() == 1 : m_tour.angle() == 360;
      }
      const auto focus = m_firstPerson ? entt::null : building;
      const auto subject = focus == entt::null ? selected : focus;
      auto at = position(registry.get<components::Transform>(subject), alpha);
      float lift = sprite.lift_px / pixelsPerTile;
      if (focus != entt::null)
      {
        const auto* identity = registry.try_get<components::Identity>(focus);
        SDL_FPoint offset{};
        if (m_anchorBuildings && identity && ECS::Walls::IsGate(identity->unit_id))
          offset = gateOffset(identity->unit_id);
        else EntityRenderer::ArtOffset(registry, focus, offset.x, offset.y);
        at.x += offset.x;
        at.y += offset.y;
        if (identity)
        {
          const auto* owner = registry.try_get<components::Owner>(focus);
          const bool isWall = ECS::Walls::IsWall(identity->unit_id);
          const bool isBarrier = isWall || ECS::Walls::IsGate(identity->unit_id);
          const auto maker = isBarrier && owner ? owner->player_id : ECS::Players::RulesPlayer(registry, focus);
          const int art = ECS::Players::ArtOf(registry, maker, identity->unit_id);
          const int piece = isWall ? wallPiece(registry, focus, focus) : 0;
          const auto dims = frame.m_buildings.dimensions(art, piece,
            buildingVariant(registry, focus, maker, isBarrier));
          lift = dims.y * 0.46f;
          if (focus != m_lastFocus)
            m_orbit.m_distance = std::clamp(1.16f * dims.x + 0.72f * dims.y, 2.5f, 9.8f);
        }
      }
      if (m_tour.video())
      {
        m_orbit.m_look.m_elevation = 0.34f + (turn * 0.25f - 0.34f) * m_tour.rise();
        m_orbit.m_distance = 4.15f - 1.0f * m_tour.rise();
      }
      m_lastFocus = building;
      m_spans.clear();
      if (m_anchorBuildings) collectBridges(registry, grid, at, m_spans);
      const bool hasDeck = focus == entt::null && !m_spans.empty() && isLandUnit(registry, grid, selected);
      const float z = (hasDeck ? surfaceHeight(m_spans, grid, at.x, at.y) :
                                Ground::HeightPx(grid, at.x, at.y) / pixelsPerTile) + lift;
      Camera camera{size, m_yaw + look().m_offset};
      const auto* vision = ECS::Vision::MapOf(registry);
      const bool allowTilt = !m_firstPerson && focus == entt::null && !m_orbit.m_overhead && !m_tour.active();
      if (m_firstPerson)
        camera.placeAtEyes(at, z + eyeHeight(registry, selected, sprite), m_firstPerson->m_elevation);
      else
      {
        auto orbit = m_orbit;
        // Поправку применяем только к этому кадру. Ручной угол и режим сверху сохраняются.
        if (allowTilt)
        {
          constexpr float maxTilt = turn * 20.0f / 360.0f;
          const float manual = std::max(0.0f, orbit.m_look.m_elevation - Orbit{}.m_look.m_elevation);
          orbit.m_look.m_elevation += maxTilt * m_cliffTilt * std::max(0.0f, 1.0f - manual / (2 * maxTilt));
        }
        camera.place(at, z, orbit, grid, vision, m_spans);
      }
      // Ракурс сравниваем с предыдущим кадром этого окна, а не соседней камеры.
      camera.m_allowCache = m_previousCamera && m_previousCamera->isSameView(camera);
      m_previousCamera.emplace(camera);
      drawSky(renderer, camera);
      if (!drawTerrain(renderer, camera, grid, vision, m_items, terrain)) return false;
      entt::entity picked = entt::null;
      const Scene scene{registry, grid, camera, selected, alpha, m_anchorBuildings, m_spans, frame.m_buildings, frame.m_subject,
                        framePoint(m_pick, size), picked, focus, camera.depth(at.x, at.y), m_tour,
                        m_tour.animationMs(m_lastDraw), m_targets,
                        m_manualHeading ? static_cast<uint8_t>(std::lround(m_yaw / headingStep)) : -1};
      m_hit = entt::null;
      if (!scene.drawObjects(renderer, m_items, m_cliffs, m_object, m_hit)) return false;
      // Используем уже отобранные видимые скалы для следующего кадра этого окна.
      if (allowTilt)
      {
        const float target = pov_cliffs::approach(m_cliffs.m_pieces, at, camera.m_forward);
        m_cliffTilt += (target - m_cliffTilt) * (1.0f - std::exp(-8.0f * std::min(dt, 0.1f)));
      }
      else m_cliffTilt = 0.0f;
      // Масштаб SDL применяется только к интерфейсу после отрисовки сцены в полном разрешении.
      if (SDL_RenderSetScale(renderer, size.m_scale, size.m_scale) != 0) return false;
      m_targets.draw(renderer, isRussian, size.m_scale);
      if (m_targets.m_click.x >= 0)
      {
        m_targets.m_click = {-1, -1};
        selectUnit(registry, m_targets.m_clicked);
      }
      if (m_pick.x >= 0)
      {
        if (picked != entt::null && m_firstPerson)
        {
          m_firstPerson.reset();
          m_isLooking = false;
        }
        if (!m_firstPerson) building = picked;
        m_pick = {-1, -1};
      }
      const char* mode = m_isPinned ? (isRussian ? "Закреплено" : "Pinned") :
                                      (isRussian ? "По выделению" : "Selection");
      std::string caption;
      if (m_tour.video())
      {
        caption = (isRussian ? "Мельница № " : "Mill #") + std::to_string(m_tour.id());
        mode = caption.c_str();
      }
      Text::DrawOutlined(renderer, Text::kGeorgia9B, 12, 10, mode, {255, 225, 152, 255}, {25, 24, 22, 255});
      const char* buildings = m_anchorBuildings ? (isRussian ? "B  Объёмные здания" : "B  360 buildings") :
                                                 (isRussian ? "B  Плоские спрайты" : "B  Flat sprites");
      const char* mouse = focus != entt::null ? (isRussian ? "ЛКМ  Обход     ПКМ  К юниту" : "Drag to orbit     RMB  Return") :
                          (isRussian ? "ЛКМ  Выбрать    ПКМ  Обзор    Alt  Номера    H  Здоровье" :
                                       "LMB  Select    RMB  Look    Alt  Numbers    H  Health");
      const char* top = !m_firstPerson && m_orbit.m_overhead ? (isRussian ? "T  Вернуть наклон" : "T  Restore tilt") :
                                                               (isRussian ? "T  Вид сверху" : "T  Top view");
      const char* eyes = m_firstPerson ? (isRussian ? "V  Назад" : "V  Back") :
                                        (isRussian ? "V  Из глаз" : "V  First person");
      const int topX = width - 12 - Text::Width(Text::kGeorgia9B, top);
      Text::DrawOutlined(renderer, Text::kGeorgia9B, 12, height - 26, mouse, {255, 225, 152, 255}, {25, 24, 22, 255});
      Text::DrawOutlined(renderer, Text::kGeorgia9B, topX - 18 - Text::Width(Text::kGeorgia9B, eyes),
                         height - 26, eyes, {255, 225, 152, 255}, {25, 24, 22, 255});
      Text::DrawOutlined(renderer, Text::kGeorgia9B, topX, height - 26, top, {255, 225, 152, 255}, {25, 24, 22, 255});
      Text::DrawOutlined(renderer, Text::kGeorgia9B, width - 12 - Text::Width(Text::kGeorgia9B, buildings),
                         10, buildings, {255, 225, 152, 255}, {25, 24, 22, 255});
      const auto* hint = Core::UnitControl::hint(registry, selected, m_hit, isRussian);
      const int cx = width / 2, cy = height / 2;
      const SDL_Color colour = hint ? SDL_Color{255, 216, 80, 255} : SDL_Color{247, 247, 235, 255};
      for (int d : {-1, 1})
      {
        SDL_SetRenderDrawColor(renderer, 24, 26, 29, 255);
        SDL_RenderDrawLine(renderer, cx + 3 * d, cy + 1, cx + 10 * d, cy + 1);
        SDL_RenderDrawLine(renderer, cx + 1, cy + 3 * d, cx + 1, cy + 10 * d);
        SDL_SetRenderDrawColor(renderer, colour.r, colour.g, colour.b, 255);
        SDL_RenderDrawLine(renderer, cx + 3 * d, cy, cx + 10 * d, cy);
        SDL_RenderDrawLine(renderer, cx, cy + 3 * d, cx, cy + 10 * d);
      }
      if (hint) Text::DrawOutlined(renderer, Text::kGeorgia10B, cx - Text::Width(Text::kGeorgia10B, hint) / 2,
                                   cy + 16, hint, colour, {22, 18, 12, 255});
      return true;
    }

    bool present(SDL_Surface* pixels, SDL_Surface* surface, SDL_Rect dest) const
    {
      if ((dest.w != surface->w || dest.h != surface->h) && SDL_FillRect(surface, nullptr, 0) != 0) return false;
      return SDL_BlitScaled(pixels, nullptr, surface, &dest) == 0 && SDL_UpdateWindowSurface(m_window.get()) == 0;
    }
  };

  UnitCamera::UnitCamera(HAL::Window& mainWindow, bool isRussian)
    : m_mainWindow(mainWindow), m_isRussian(isRussian)
  {
  }

  UnitCamera::~UnitCamera()
  {
    close();
  }

  void UnitCamera::close()
  {
    while (!m_views.empty()) remove(*m_views.back());
  }

  void UnitCamera::remove(View& view)
  {
    if (SDL_GetMouseFocus() == view.m_window.get()) SDL_ShowCursor(SDL_DISABLE);
    view.m_control.release();
    const auto it = std::find_if(m_views.begin(), m_views.end(), [&](const auto& v) { return v.get() == &view; });
    if (it != m_views.end()) m_views.erase(it);
    if (m_views.empty())
    {
      m_frames.clear();
      m_terrain.reset();
    }
  }

  void UnitCamera::reportError(const char* operation)
  {
    SDL_LogError(SDL_LOG_CATEGORY_RENDER, "[UnitCamera] %s: %s", operation, SDL_GetError());
    Messages::Post(m_isRussian ? "Ошибка камеры юнита. Подробности в журнале." :
                                 "Unit camera failed. See the log for details.");
  }

  void UnitCamera::followSelection()
  {
    open(entt::null);
  }

  void UnitCamera::openSelection(const entt::registry& registry)
  {
    const auto selection = registry.view<const components::Selectable>();
    bool hasUnits = false;
    for (auto entity : selection)
    {
      if (!selection.get<const components::Selectable>(entity).is_selected || !canFollow(registry, entity)) continue;
      hasUnits = true;
      const auto it = std::find_if(m_views.begin(), m_views.end(), [entity](const auto& v)
      {
        return v->m_unit == entity;
      });
      if (it == m_views.end()) open(entity);
      else
      {
        auto& view = **it;
        view.m_isPinned = true;
        SDL_RestoreWindow(view.m_window.get());
        SDL_RaiseWindow(view.m_window.get());
      }
    }
    if (!hasUnits) Messages::Post(m_isRussian ? "Выберите своих юнитов" : "Select your units");
  }

  void UnitCamera::open(entt::entity unit)
  {
    auto view = std::make_unique<View>();
    view->m_isPinned = unit != entt::null;
    view->m_unit = unit;
    const auto* title = m_isRussian ?
      "OpenAoK  |  WASD / стрелки   E — действие   Пробел — стоп   P — закрепить" :
      "OpenAoK  |  WASD / arrows   E to act   Space to stop   P to pin";
    SDL_Rect area{};
    const int display = SDL_GetWindowDisplayIndex(m_mainWindow.GetSDLWindow());
    if (display < 0) return reportError("SDL_GetWindowDisplayIndex");
    if (SDL_GetDisplayUsableBounds(display, &area) != 0) return reportError("SDL_GetDisplayUsableBounds");
    const int initialWidth = std::clamp((area.w - 48) / 3, width / 2, width);
    const int initialHeight = initialWidth * height / width;
    const int rows = std::max(1, area.h / (initialHeight + 46));
    const int columns = std::max(1, area.w / (initialWidth + 12));
    const auto index = static_cast<int>(m_views.size());
    const int x = area.x + area.w - initialWidth - 12 - (index / rows % columns) * (initialWidth + 12);
    const int y = area.y + 36 + (index % rows) * (initialHeight + 46);
    constexpr Uint32 flags = SDL_WINDOW_RESIZABLE | SDL_WINDOW_HIDDEN;
#ifdef _WIN32
    const auto mode = pov_output::requested();
    SDL_RendererInfo info{};
    if (mode != pov_output::Mode::Surface && !view->m_tour.active() && !SDL_getenv("OPENAOK_POV_RECORD") &&
        SDL_GetRendererInfo(m_mainWindow.GetSDLRenderer(), &info) == 0 && std::strcmp(info.name, "opengl") == 0)
    {
      const bool direct = mode == pov_output::Mode::Direct;
      view->m_window.reset(SDL_CreateWindow(title, x, y, initialWidth, initialHeight,
                                           direct ? flags | SDL_WINDOW_OPENGL : flags));
      auto output = std::make_unique<pov_output::Output>();
      if (view->m_window && output->init(m_mainWindow.GetSDLWindow(), view->m_window.get(), mode))
      {
        view->m_output = std::move(output);
        view->m_isDirect = direct;
      }
      else
      {
        SDL_LogWarn(SDL_LOG_CATEGORY_RENDER, "POV: using SDL surface: %s", SDL_GetError());
        view->m_window.reset();
      }
    }
#endif
    if (!view->m_window)
      view->m_window.reset(SDL_CreateWindow(title, x, y, initialWidth, initialHeight, flags));
    if (!view->m_window) return reportError("SDL_CreateWindow");
    SDL_SetWindowMinimumSize(view->m_window.get(), width / 2, height / 2);
    SDL_ShowWindow(view->m_window.get());
    m_views.push_back(std::move(view));
  }

  bool UnitCamera::handleEvent(const SDL_Event& event, const ECS::Simulation& simulation, bool allowToggle)
  {
    const auto id = eventWindow(event);
    if (id == 0) return false;
    const bool isMain = id == SDL_GetWindowID(m_mainWindow.GetSDLWindow());
    const auto it = std::find_if(m_views.begin(), m_views.end(), [id](const auto& v)
    {
      return SDL_GetWindowID(v->m_window.get()) == id;
    });
    if (!isMain && it == m_views.end()) return true;
    if (event.type == SDL_KEYDOWN && event.key.keysym.sym == SDLK_F8 &&
        (event.key.keysym.mod & (KMOD_CTRL | KMOD_ALT | KMOD_GUI)) == 0 && (!isMain || allowToggle))
    {
      if (event.key.repeat) return true;
      if (event.key.keysym.mod & KMOD_SHIFT)
      {
        if (allowToggle) openSelection(simulation.GetRegistry());
      }
      else if (!isMain) remove(**it);
      else
      {
        const auto single = std::find_if(m_views.begin(), m_views.end(), [](const auto& v)
        {
          return !v->m_isPinned;
        });
        if (single != m_views.end()) remove(**single);
        else followSelection();
      }
      return true;
    }
    if (isMain) return false;
    auto& view = **it;
    if (event.type == SDL_WINDOWEVENT)
    {
      switch (event.window.event)
      {
      case SDL_WINDOWEVENT_CLOSE: remove(view); break;
      case SDL_WINDOWEVENT_ENTER: SDL_ShowCursor(SDL_ENABLE); break;
      case SDL_WINDOWEVENT_LEAVE: SDL_ShowCursor(SDL_DISABLE); break;
      case SDL_WINDOWEVENT_FOCUS_LOST:
      case SDL_WINDOWEVENT_MINIMIZED:
        view.m_control.release();
        view.m_targets.m_alt = false;
        view.m_targets.m_page = 0;
        view.m_targets.m_click = {-1, -1};
        view.m_isLooking = false;
        break;
      default: break;
      }
    }
    else if (event.type == SDL_KEYDOWN || event.type == SDL_KEYUP)
    {
      if (event.type == SDL_KEYDOWN && event.key.keysym.sym == SDLK_ESCAPE) remove(view);
      else if (event.type == SDL_KEYDOWN && !event.key.repeat && event.key.keysym.scancode == SDL_SCANCODE_P &&
               view.m_unit != entt::null)
        view.m_isPinned = !view.m_isPinned;
      else if (event.type == SDL_KEYDOWN && !event.key.repeat && event.key.keysym.scancode == SDL_SCANCODE_B)
        view.m_anchorBuildings = !view.m_anchorBuildings;
      else if (event.type == SDL_KEYDOWN && !event.key.repeat &&
               (event.key.keysym.scancode == SDL_SCANCODE_V || event.key.keysym.scancode == SDL_SCANCODE_T))
        view.changeView(event.key.keysym.scancode);
      else if (allowToggle && !view.shortcut(simulation.GetRegistry(), event.key) && view.m_isReady)
        view.m_control.key(event.key);
    }
    else if (event.type == SDL_MOUSEWHEEL && !view.m_firstPerson)
    {
      const float wheel = static_cast<float>(event.wheel.y);
      const float step = event.wheel.direction == SDL_MOUSEWHEEL_FLIPPED ? -wheel : wheel;
      view.m_orbit.m_distance = std::clamp(view.m_orbit.m_distance - step * 0.4f, 2.5f,
                                               view.m_orbit.m_focus == entt::null ? 8.0f : 13.0f);
    }
    else if (event.type == SDL_MOUSEBUTTONDOWN && event.button.button == SDL_BUTTON_RIGHT)
    {
      view.m_isLooking = true;
      view.m_lookStartMs = event.button.timestamp;
      view.m_startLook = view.look();
      view.m_dragStart = {event.button.x, event.button.y};
    }
    else if (event.type == SDL_MOUSEMOTION && view.m_isLooking)
    {
      view.lookAt(event.motion.x, event.motion.y);
    }
    else if (event.type == SDL_MOUSEMOTION && !view.m_firstPerson && view.m_orbit.m_focus != entt::null &&
             (event.motion.state & SDL_BUTTON_LMASK))
    {
      auto& orbit = view.m_orbit;
      auto& angles = orbit.m_look;
      angles.m_offset = std::remainder(angles.m_offset - event.motion.xrel * 0.008f, turn);
      if (!orbit.m_overhead)
        angles.m_elevation = std::clamp(angles.m_elevation + event.motion.yrel * 0.004f, 0.22f, turn * 0.25f);
    }
    else if (event.type == SDL_MOUSEBUTTONUP && event.button.button == SDL_BUTTON_RIGHT)
    {
      // Короткий щелчок сбрасывает обзор даже при ложном движении от захвата мыши.
      constexpr Uint32 clickMs = 180;
      if (view.m_isLooking && (event.button.timestamp - view.m_lookStartMs <= clickMs ||
                               !view.lookAt(event.button.x, event.button.y)))
      {
        if (view.m_firstPerson) view.m_firstPerson.emplace();
        else view.m_orbit = Orbit{};
        view.m_pick = {-1, -1};
      }
      view.m_isLooking = false;
    }
    else if (event.type == SDL_MOUSEBUTTONDOWN && (event.button.button == SDL_BUTTON_LEFT ||
             (event.button.button == SDL_BUTTON_MIDDLE && view.m_anchorBuildings)))
    {
      int w, h;
      SDL_GetWindowSize(view.m_window.get(), &w, &h);
      const auto area = contentRect(w, h);
      const SDL_Point mouse{event.button.x, event.button.y};
      if (!SDL_PointInRect(&mouse, &area)) return true;
      const SDL_FPoint point{(mouse.x - area.x + 0.5f) / area.w, (mouse.y - area.y + 0.5f) / area.h};
      if (event.button.button == SDL_BUTTON_MIDDLE) view.m_pick = point;
      else
      {
        if (view.m_targets.m_alt)
        {
          const auto hud = framePoint(point, PovResolution{width});
          for (const auto& mark : view.m_targets.m_marks)
            if (SDL_PointInRect(&hud, &mark.m_badge))
            {
              view.selectUnit(simulation.GetRegistry(), mark.m_unit);
              return true;
            }
        }
        view.m_targets.m_click = point;
      }
    }
    return true;
  }

  void UnitCamera::update(const ECS::Simulation& simulation, bool allowCommands)
  {
    if (m_views.empty()) return;
    const auto& registry = simulation.GetRegistry();
    const auto* focus = SDL_GetKeyboardFocus();
    for (const auto& view : m_views)
    {
      if (!allowCommands || view->m_window.get() != focus || !view->m_isReady ||
          (!view->m_isPinned && view->m_unit != ECS::Selection::Commanded(registry, Core::LocalPlayer())))
      {
        view->m_control.release();
        continue;
      }
      view->m_control.update(simulation, view->m_unit, view->m_hit,
                             view->m_yaw + turn / 8);
    }
  }

  void UnitCamera::draw(const ECS::Simulation& simulation, float alpha)
  {
    if (m_views.empty()) return;
    const auto* focus = SDL_GetKeyboardFocus();
    const bool isGameActive = focus == m_mainWindow.GetSDLWindow() ||
      std::any_of(m_views.begin(), m_views.end(), [focus](const auto& v) { return v->m_window.get() == focus; });
    const auto now = SDL_GetTicks64();
    constexpr Uint64 interval = 1000 / framesPerSecond;
    const auto backgroundDelay = interval * std::min<std::size_t>(m_views.size(), 6);
    View* active = nullptr;
    for (std::size_t i = m_views.size(); i > 0; --i)
    {
      auto& view = *m_views[i - 1];
      if (view.m_isPinned && !canFollow(simulation.GetRegistry(), view.m_unit))
      {
        remove(view);
        continue;
      }
      auto* window = view.m_window.get();
      const auto flags = SDL_GetWindowFlags(window);
      view.m_isBackground = false;
#ifdef _WIN32
      if (view.m_output && view.m_output->hasPending())
      {
        auto& output = *view.m_output;
        auto* surface = flags & SDL_WINDOW_MINIMIZED ? nullptr : SDL_GetWindowSurface(window);
        const auto dest = surface ? contentRect(surface->w, surface->h) : SDL_Rect{};
        SDL_Surface* pixels = nullptr;
        // После изменения размера не показываем кадр с устаревшим разрешением.
        if (surface && output.frontWidth() == resolutionFor(dest.w, Core::Profile::Current().m_povMaxWidth).m_width)
          for (const auto& frame : m_frames)
            if (frame->m_resolution.m_width == output.frontWidth()) pixels = frame->m_pixels.get();
        bool ready = false;
        if (!output.poll(pixels, ready) || (ready && !view.present(pixels, surface, dest)))
        {
          view.useSurface();
        }
        else if (output.isFull()) continue;
      }
#endif
      if (flags & SDL_WINDOW_MINIMIZED) continue;
      if (isGameActive != ((flags & SDL_WINDOW_ALWAYS_ON_TOP) != 0))
        SDL_SetWindowAlwaysOnTop(window, isGameActive ? SDL_TRUE : SDL_FALSE);
      if (window == focus) active = &view;
      else view.m_isBackground = true;
    }

    // Если до срока остались считаные миллисекунды, пропуск целого кадра
    // с VSync обходится дороже. Ждём только один раз и только при пустой
    // очереди готовых окон. После пробуждения проверяем реальное время.
    constexpr Uint64 maxWait = 5;
    const auto isReady = [](const View& view, Uint64 delay, Uint64 waitLimit)
    {
      const auto elapsed = SDL_GetTicks64() - view.m_lastDraw;
      if (elapsed >= delay) return true;
      if (delay - elapsed > waitLimit) return false;
      SDL_Delay(static_cast<Uint32>(delay - elapsed));
      return SDL_GetTicks64() - view.m_lastDraw >= delay;
    };
    const auto render = [&](View& view)
    {
      if (!drawView(view, simulation, alpha))
      {
        reportError("render");
        remove(view);
      }
    };
    if (m_views.empty()) return;
    // С ростом очереди уменьшаем допустимую паузу. При управлении другим
    // POV фоновая камера вообще не задерживает обработку ввода.
    const auto backgroundWait = active ? 0 : std::max<Uint64>(1, maxWait / m_views.size());
    if (active && isReady(*active, interval, m_views.size() == 1 ? maxWait : 0)) render(*active);

    // Сначала самое давно ожидающее окно. За один проход рисуем хотя бы одно
    // готовое фоновое окно, даже если активная камера исчерпала интервал.
    const auto spacing = backgroundDelay / std::max<std::size_t>(1, m_views.size());
    for (std::size_t drawn = 0; ; ++drawn)
    {
      View* oldest = nullptr;
      for (const auto& v : m_views)
        if (v->m_isBackground && (!oldest || v->m_lastDraw < oldest->m_lastDraw)) oldest = v.get();
      if (!oldest) break;
      // Задержку второй и последующих камер считаем на начало прохода.
      // Иначе долгая отрисовка первой сама создаёт повод рисовать ещё одну.
      if (drawn)
      {
        if (now - oldest->m_lastDraw < backgroundDelay + spacing ||
            SDL_GetTicks64() - now >= interval) break;
      }
      else if (!isReady(*oldest, backgroundDelay, backgroundWait)) break;
      oldest->m_isBackground = false;
      render(*oldest);
    }
  }

  bool UnitCamera::drawView(View& view, const ECS::Simulation& simulation, float alpha)
  {
    const auto now = SDL_GetTicks64();
    const auto elapsed = now - view.m_lastDraw;
    view.m_lastDraw = now;
    auto* renderer = m_mainWindow.GetSDLRenderer();
    SDL_Surface* surface = nullptr;
    int w = 0, h = 0;
#ifdef _WIN32
    if (view.m_isDirect) SDL_GL_GetDrawableSize(view.m_window.get(), &w, &h);
    else
#endif
    {
      surface = SDL_GetWindowSurface(view.m_window.get());
      if (!surface) return false;
      w = surface->w;
      h = surface->h;
    }
    auto dest = contentRect(w, h);
    const auto size = resolutionFor(dest.w, Core::Profile::Current().m_povMaxWidth);
    auto it = std::find_if(m_frames.begin(), m_frames.end(), [&](const auto& frame)
    {
      return frame->m_resolution.m_width == size.m_width;
    });
    if (it == m_frames.end())
    {
      auto frame = std::make_unique<Frame>(size);
      if (!frame->create(renderer)) return false;
      it = m_frames.insert(it, std::move(frame));
    }
    // Все окна используют один рендерер, а размер ромбов не зависит от разрешения кадра.
    if (!m_terrain) m_terrain = std::make_unique<PovTerrain>();
    auto& frame = **it;
    auto* pixels = frame.m_pixels.get();
    auto* previous = SDL_GetRenderTarget(renderer);
    if (SDL_SetRenderTarget(renderer, frame.m_target.get()) != 0) return false;
    bool isOk = view.render(renderer, frame, *m_terrain, simulation, alpha, static_cast<float>(elapsed) * 0.001f, m_isRussian) &&
      SDL_RenderSetScale(renderer, 1.0f, 1.0f) == 0;
#ifdef _WIN32
    if (isOk && view.m_output)
    {
      isOk = SDL_RenderFlush(renderer) == 0 && (view.m_isDirect ?
        view.m_output->show(view.m_window.get(), dest, pixels->w, pixels->h, h) :
        view.m_output->enqueue(pixels->w, pixels->h));
      if (isOk) return SDL_SetRenderTarget(renderer, previous) == 0;
      isOk = view.useSurface();
      if (isOk && !surface)
      {
        surface = SDL_GetWindowSurface(view.m_window.get());
        isOk = surface != nullptr;
        if (isOk) dest = contentRect(surface->w, surface->h);
      }
    }
#endif
    isOk = isOk && SDL_RenderReadPixels(renderer, nullptr, pixels->format->format, pixels->pixels, pixels->pitch) == 0;
    if (SDL_SetRenderTarget(renderer, previous) != 0) return false;
    if (!isOk) return false;
    if (view.m_tour.active())
    {
      if (!view.m_tour.capture(pixels)) return false;
      if (!view.m_tour.active()) view.m_orbit = Orbit{};
    }
    else if (view.m_isReady && SDL_getenv("OPENAOK_POV_RECORD"))
    {
      const auto& at = simulation.GetRegistry().get<components::Transform>(view.m_unit);
      const auto& targets = view.m_targets;
      view.m_tour.record(pixels, now, view.m_unit, position(at, alpha), view.m_yaw, view.look().m_offset,
                         targets.m_showHealth, targets.m_alt, targets.m_page, targets.m_choices.size());
    }
    return view.present(pixels, surface, dest);
  }
}
