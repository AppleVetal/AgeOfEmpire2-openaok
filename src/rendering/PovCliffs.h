#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <iterator>
#include <vector>
#include <SDL2/SDL.h>

#include "core/Cliffs.h"
#include "core/IsometricMath.h"
#include "core/Types.h"
#include "hal/GraphicCache.h"

namespace Rendering::pov_cliffs
{
  constexpr int unitClass = 34;
  constexpr float halfCell = 1.5f;
  constexpr float crestOffset = -0.57f;

  // Видимая секция карты с расстоянием до камеры в плоскости земли.
  struct VisiblePiece
  {
    const Core::Cliffs::Piece* m_piece;
    SDL_FPoint m_at;
    float m_distanceSquared;
    uint32_t m_slp;
    int m_frame;
  };

  // Поперечное сечение от верхнего края обрыва к подножию.
  struct Section
  {
    SDL_FPoint m_center;
    SDL_FPoint m_span;
  };

  // Переводим связи из осей карты DAT в оси сетки. Широкая грань видна
  // в исходной изометрии, у обратной грани заблокирована только одна клетка.
  constexpr Section endSection(SDL_FPoint center, int side, int link)
  {
    constexpr SDL_FPoint along[] = {{0, -1}, {1, 0}, {0, 1}, {-1, 0}};
    const float span = link > 0 ? halfCell : -0.5f;
    return {{center.x + along[side].x * halfCell, center.y + along[side].y * halfCell},
            side % 2 == 0 ? SDL_FPoint{span, 0} : SDL_FPoint{0, span}};
  }

  // В узле поворота оба рукава заканчиваются на общей диагонали.
  constexpr std::array<Section, 3> sections(const Core::Cliffs::Piece& piece, SDL_FPoint at)
  {
    const SDL_FPoint center{at.x + halfCell - piece.y2 * 0.5f, at.y - halfCell + piece.x2 * 0.5f};
    std::array<Section, 3> path{};
    int first = -1;
    for (int side = 0; side < 4; ++side)
    {
      const int link = piece.links[side];
      if (!link) continue;
      if (first < 0)
      {
        first = side;
        path[0] = endSection(center, side, link);
        path[1] = {center, path[0].m_span};
        path[2] = endSection(center, (side + 2) % 4, link);
        path[2].m_span = {};
      }
      else
      {
        path[2] = endSection(center, side, link);
        if ((side - first) % 2 != 0)
        {
          path[1].m_span.x += path[2].m_span.x;
          path[1].m_span.y += path[2].m_span.y;
        }
      }
    }
    return path;
  }

  // Оцениваем близость к гребню по обеим половинам секции, включая повороты и окончания.
  inline float approach(const std::vector<VisiblePiece>& pieces, SDL_FPoint at, SDL_FPoint forward)
  {
    constexpr float startDistance = 4.0f;
    constexpr float fullDistance = 1.5f;
    constexpr auto crest = [](const Section& s)
    {
      return SDL_FPoint{s.m_center.x + crestOffset * s.m_span.x, s.m_center.y + crestOffset * s.m_span.y};
    };
    constexpr auto smooth = [](float value)
    {
      const float t = std::clamp(value, 0.0f, 1.0f);
      return t * t * (3.0f - 2.0f * t);
    };
    float weight = 0.0f;
    for (const auto& cliff : pieces)
    {
      const auto path = sections(*cliff.m_piece, cliff.m_at);
      const auto middle = crest(path[1]);
      for (int i : {0, 2})
      {
        // Поперечник направлен вниз. На заострённом конце берём его из середины секции.
        auto span = path[i].m_span;
        if (span.x == 0 && span.y == 0) span = path[1].m_span;
        const float facing = (forward.x * span.x + forward.y * span.y) / (std::abs(span.x) + std::abs(span.y));
        if (facing <= 0) continue;
        const auto end = crest(path[i]);
        const float dx = end.x - middle.x, dy = end.y - middle.y;
        const float x = middle.x - at.x, y = middle.y - at.y;
        const float t = std::clamp(-(x * dx + y * dy) / (dx * dx + dy * dy), 0.0f, 1.0f);
        const float rx = x + dx * t, ry = y + dy * t;
        const float distanceSquared = rx * rx + ry * ry;
        if (distanceSquared >= startDistance * startDistance || rx * span.x + ry * span.y <= 0) continue;
        const float distance = std::sqrt(distanceSquared);
        const float ahead = (rx * forward.x + ry * forward.y) / distance;
        const float proximity = smooth((startDistance - distance) / (startDistance - fullDistance));
        weight = std::max(weight, proximity * smooth(std::min(facing, ahead)));
      }
    }
    return weight;
  }

  // Профиль камня от плато к подножию. Ноль по текстуре соответствует светлой кромке.
  struct Sample
  {
    float m_offset;
    float m_height;
    float m_v;
    Uint8 m_alpha;
  };

  constexpr Sample profile[] = {
    {-1.00f, 0.00f, 0.65f,   0},
    {-0.90f, 0.00f, 0.57f, 220},
    {-0.79f, 0.03f, 0.36f, 255},
    {-0.68f, 0.10f, 0.14f, 255},
    {crestOffset, 0.18f, 0.00f, 255},
    {-0.51f, 0.17f, 0.08f, 255},
    {-0.42f, 0.03f, 0.21f, 255},
    {-0.25f, 0.00f, 0.38f, 255},
    { 0.00f, 0.00f, 0.57f, 255},
    { 0.25f, 0.00f, 0.75f, 255},
    { 0.51f, 0.04f, 0.90f, 255},
    { 0.78f, 0.00f, 1.00f, 210},
    { 1.00f, 0.00f, 1.00f,   0}
  };

  // Полоса исходного рисунка от освещённой кромки до основания.
  struct Strip
  {
    float m_x;
    float m_top;
    float m_depth;
  };

  constexpr int steps = 8;
  constexpr int columns = 2 * steps + 1;

  // Берём общую непрозрачную часть соседних столбцов, чтобы при интерполяции
  // через резкие сколы не проступала трава.
  inline Strip stripAt(const HAL::GraphicAtlas& atlas, int frame, int x, int radius, bool isReverse)
  {
    const auto& pic = atlas.frames[frame];
    const int top = std::max(0, pic.hotspot_y - Core::IsometricMath::TILE_WIDTH);
    const int bottom = std::min(pic.rect.h - 1, pic.hotspot_y + Core::IsometricMath::TILE_WIDTH);
    int first = top;
    int last = top;
    int start = top;
    for (int y = top; y <= bottom; ++y)
    {
      for (int u = x - radius; u <= x + radius; ++u)
      {
        if (atlas.Covers(frame, u, y)) continue;
        start = y + 1;
        break;
      }
      if (y - start <= last - first) continue;
      first = start;
      last = y;
    }
    if (isReverse) std::swap(first, last);
    constexpr int maxDepth = Core::IsometricMath::TILE_HEIGHT * 3 / 2;
    const int depth = std::clamp(last - first, -maxDepth, maxDepth);
    return {x + 0.5f, first + 0.5f, static_cast<float>(depth)};
  }

  // Координаты внутри кадра не зависят от камеры и расположения страниц атласа.
  struct Mapping
  {
    uint32_t m_slp;
    int m_frame;
    std::array<Strip, columns> m_strips;
  };

  // Список видимых секций обновляется каждый кадр, развёртки живут вместе с камерой.
  struct Layer
  {
    std::vector<VisiblePiece> m_pieces;
    std::vector<Mapping> m_mappings;

    const Mapping& mapping(const VisiblePiece& cliff, const HAL::GraphicAtlas& atlas)
    {
      for (const auto& entry : m_mappings)
        if (entry.m_slp == cliff.m_slp && entry.m_frame == cliff.m_frame) return entry;

      const auto& pic = atlas.frames[cliff.m_frame];
      const auto& links = cliff.m_piece->links;
      const bool hasFace = std::find(links.begin(), links.end(), 1) != links.end();
      const bool hasLip = std::find(links.begin(), links.end(), -1) != links.end();
      const bool hasTip = std::count(links.begin(), links.end(), 0) == 3;
      const bool hasVertical = links[0] || links[2];
      const bool hasHorizontal = links[1] || links[3];
      const bool isCorner = hasVertical && hasHorizontal;

      // Ширина исходного участка в пикселях зависит от формы секции.
      constexpr int halfTile = Core::IsometricMath::TILE_WIDTH / 2;
      int center = pic.hotspot_x;
      int step = 6;
      if (hasTip)
      {
        center = pic.rect.w / 2;
        step = hasFace ? 7 : 5;
      }
      else if (hasFace && hasLip)
      {
        // У четырёх переходных секций освещённая грань расположена асимметрично.
        // В последней секции слева от точки привязки нарисована глубокая тень.
        step = 5;
        if (links[1] > 0) center += 72;
        else if (links[2] > 0) center -= 72;
        else if (links[0] > 0) center -= 12;
        else
        {
          center += 24;
          step = 2;
        }
      }
      else if (isCorner)
      {
        if (hasFace) step = 9;
      }
      else
      {
        center += (hasHorizontal ? 1 : -1) * (hasFace ? halfTile : -halfTile / 4);
      }
      auto& entry = m_mappings.emplace_back(Mapping{cliff.m_slp, cliff.m_frame, {}});
      for (int i = 0; i < columns; ++i)
      {
        const int x = std::clamp(center + (steps - i) * step, 0, pic.rect.w - 1);
        entry.m_strips[i] = stripAt(atlas, cliff.m_frame, x, step, !hasFace);
      }
      return entry;
    }
  };

  // Привязка сколов к карте сохраняет рисунок при повороте камеры и на стыках секций.
  inline float variation(SDL_FPoint p)
  {
    const auto x = static_cast<uint32_t>(std::lround(p.x * 16));
    const auto y = static_cast<uint32_t>(std::lround(p.y * 16));
    uint32_t hash = x * 0x85ebca6bu + y * 0xc2b2ae35u;
    hash = (hash ^ (hash >> 16)) * 0x7feb352du;
    return static_cast<float>((hash ^ (hash >> 15)) & 255u) / 127.5f - 1.0f;
  }

  // Проекция вершины и расстояние до камеры для отсечения и сортировки граней.
  struct Vertex
  {
    SDL_Vertex m_screen;
    float m_distance;
  };

  // Индекс первого угла четырёхугольника в сетке и его глубина.
  struct Face
  {
    int m_index;
    float m_depth;
  };

  template<class TProject>
  bool draw(SDL_Renderer* renderer, Layer& layer, const VisiblePiece& cliff, TProject project)
  {
    auto& graphics = HAL::GraphicCache::Get();
    const auto* atlas = graphics.GetAtlas(cliff.m_slp);
    if (!atlas || cliff.m_frame < 0 || cliff.m_frame >= static_cast<int>(atlas->frames.size()) ||
        atlas->frames[cliff.m_frame].rect.w <= 0 || atlas->frames[cliff.m_frame].rect.h <= 0)
    {
      SDL_SetError("Missing cliff frame %u:%d", cliff.m_slp, cliff.m_frame);
      return false;
    }
    const auto& pic = atlas->frames[cliff.m_frame];
    const auto art = graphics.Art(cliff.m_slp, Core::PLAYER_GAIA);
    auto* page = art.PageOf(pic.rect);
    const auto src = art.On(pic.rect);
    int width, height;
    if (SDL_QueryTexture(page, nullptr, nullptr, &width, &height) != 0) return false;

    const auto& mapping = layer.mapping(cliff, *atlas);
    constexpr int rows = static_cast<int>(std::size(profile));
    constexpr int maxFaces = 2 * steps * (rows - 1);
    SDL_Vertex vertices[columns * rows];
    float distances[std::size(vertices)];
    Face faces[maxFaces];
    int count = 0;
    const auto path = sections(*cliff.m_piece, cliff.m_at);
    const bool hasTip = path[2].m_span.x == 0 && path[2].m_span.y == 0;
    for (int column = 0; column < columns; ++column)
    {
      const auto& end = path[column < steps ? 0 : 2];
      const float t = static_cast<float>(std::abs(column - steps)) / steps;
      const float strength = hasTip && column > steps ? 1.0f - t : 1.0f;
      const auto mix = [t](SDL_FPoint a, SDL_FPoint b)
      {
        return SDL_FPoint{a.x + t * (b.x - a.x), a.y + t * (b.y - a.y)};
      };
      const auto center = mix(path[1].m_center, end.m_center);
      const auto span = mix(path[1].m_span, end.m_span);
      const auto& strip = mapping.m_strips[column];
      const float chip = variation(center);
      const bool isJoint = column == 0 || column == columns - 1;
      for (int row = 0; row < rows; ++row)
      {
        const auto& sample = profile[row];
        const float offset = sample.m_offset + 0.11f * chip * (1 - std::abs(sample.m_offset));
        SDL_FPoint p{center.x + offset * span.x, center.y + offset * span.y};
        // Одинаковый излом на обоих концах стыка скрывает прямой шов между рисунками.
        if (isJoint)
        {
          const float shift = 0.05f * variation(p);
          p.x += shift * span.y;
          p.y -= shift * span.x;
        }
        const float rise = sample.m_height * strength * (1 + 0.17f * chip);
        const Uint8 light = isJoint ? 215 : 255;
        const SDL_Color color{light, light, light, static_cast<Uint8>(sample.m_alpha * strength)};
        const int i = column * rows + row;
        const auto vertex = project(p, rise, color);
        vertices[i] = vertex.m_screen;
        vertices[i].tex_coord = {(src.x + strip.m_x) / width,
                                 (src.y + strip.m_top + strip.m_depth * sample.m_v) / height};
        distances[i] = vertex.m_distance;
        if (!column || !row) continue;
        const int j = i - rows - 1;
        if (std::min({distances[j], distances[j + 1], distances[i - 1], distances[i]}) <= 0.1f) continue;
        faces[count++] = {j, distances[j] + distances[j + 1] + distances[i - 1] + distances[i]};
      }
    }
    std::sort(faces, faces + count, [](const Face& a, const Face& b) { return a.m_depth > b.m_depth; });
    int indices[6 * maxFaces];
    int n = 0;

    // У соседних секций обход вершин может быть противоположным.
    const auto& span = path[0].m_span;
    const float winding = span.x * (path[1].m_center.y - path[0].m_center.y)
                        - span.y * (path[1].m_center.x - path[0].m_center.x);
    auto triangle = [&](int a, int b, int c)
    {
      const auto& p = vertices[a].position;
      const auto& q = vertices[b].position;
      const auto& r = vertices[c].position;
      if (((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)) * winding <= 0) return;
      indices[n++] = a;
      indices[n++] = b;
      indices[n++] = c;
    };
    for (int f = 0; f < count; ++f)
    {
      const int j = faces[f].m_index;
      triangle(j, j + 1, j + rows);
      triangle(j + 1, j + rows + 1, j + rows);
    }
    return !n || SDL_RenderGeometry(renderer, page, vertices, static_cast<int>(std::size(vertices)), indices, n) == 0;
  }
}
