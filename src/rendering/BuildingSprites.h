#pragma once

#include <SDL2/SDL.h>
#include <memory>
#include <vector>

namespace Rendering
{
  // Сохраняет пропорции кадра и угол обзора при изменении числа пикселей.
  struct PovResolution
  {
    static constexpr int baseWidth = 800;
    static constexpr int baseHeight = 450;
    int m_width;
    int m_height;
    float m_scale;
    float m_focal;

    constexpr explicit PovResolution(int width)
      : m_width(width), m_height(width * baseHeight / baseWidth),
        m_scale(static_cast<float>(width) / baseWidth), m_focal(406.0f * m_scale)
    {
    }
  };

  // Переводит вершины ландшафта и построек в одну систему координат камеры.
  struct PovProjection
  {
    const PovResolution m_resolution;
    SDL_FPoint m_eye{};
    SDL_FPoint m_forward{};
    float m_z = 0.0f;
    float m_sin = 0.0f;
    float m_cos = 1.0f;

    constexpr explicit PovProjection(PovResolution resolution) : m_resolution(resolution)
    {
    }

    constexpr bool isSameView(const PovProjection& other) const
    {
      return m_resolution.m_width == other.m_resolution.m_width &&
        m_eye.x == other.m_eye.x && m_eye.y == other.m_eye.y && m_z == other.m_z &&
        m_forward.x == other.m_forward.x && m_forward.y == other.m_forward.y &&
        m_sin == other.m_sin && m_cos == other.m_cos;
    }

    constexpr float depth(float x, float y) const
    {
      return (x - m_eye.x) * m_forward.x + (y - m_eye.y) * m_forward.y;
    }

    constexpr float side(float x, float y) const
    {
      return (y - m_eye.y) * m_forward.x - (x - m_eye.x) * m_forward.y;
    }

    constexpr float distance(float x, float y, float z) const
    {
      return depth(x, y) * m_cos + (m_z - z) * m_sin;
    }
  };

  // Состояние одной видимой постройки без ссылок на симуляцию.
  struct BuildingPose
  {
    int m_id;
    int m_piece;
    float m_x, m_y, m_ground;
    SDL_Color m_team;
    Uint8 m_opacity;
    bool m_isFogged;
    bool m_isSite;
    bool m_isOpen;
    Uint64 m_animationMs = 0;
    Uint32 m_variant = 0;
  };

  // Видимые пиксели сопровождаемого юнита в экранных координатах.
  struct PovSilhouette
  {
    SDL_Rect m_bounds{};
    std::vector<Uint8> m_mask;
  };

  // Формирует прозрачный спрайт здания для текущего ракурса и хранит его маску.
  class BuildingSprites
  {
  public:
    BuildingSprites();
    ~BuildingSprites();

    bool draw(SDL_Renderer* renderer, const PovProjection& camera, const BuildingPose& pose, bool allowCache,
              const PovSilhouette* subject);
    SDL_FPoint dimensions(int id, int piece, Uint32 variant);
    bool covers(int x, int y) const;
    SDL_FPoint attachment(int index) const;

  private:
    struct Storage;
    std::unique_ptr<Storage> m_data;
  };
}
