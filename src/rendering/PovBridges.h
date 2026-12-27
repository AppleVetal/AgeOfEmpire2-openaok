#pragma once

#include <cmath>

namespace Rendering::pov_bridges
{
  // В сценариях секция занимает три клетки поперёк и две вдоль моста.
  constexpr float halfWidth = 1.5f;
  constexpr float halfLength = 1.0f;
  constexpr float deckHeight = 0.72f;

  constexpr bool isBridge(int id)
  {
    return (id >= 605 && id <= 610) || (id >= 738 && id <= 743);
  }

  constexpr bool isAlongX(int id)
  {
    return (id >= 608 && id <= 610) || (id >= 741 && id <= 743);
  }

  // В обоих направлениях первая секция поднимается от берега, последняя спускается.
  constexpr float height(int id, float along)
  {
    if (id == 605 || id == 608) return deckHeight * (halfLength + along) / (2 * halfLength);
    if (id == 607 || id == 610) return deckHeight * (halfLength - along) / (2 * halfLength);
    return deckHeight;
  }

  // Хранит положение видимого пролёта и определяет, есть ли под юнитом настил.
  struct Span
  {
    int m_id;
    float m_x, m_y, m_ground;

    float surface(float x, float y, float ground) const
    {
      const float along = isAlongX(m_id) ? x - m_x : y - m_y;
      const float across = isAlongX(m_id) ? y - m_y : x - m_x;
      if (std::abs(along) > halfLength || std::abs(across) > halfWidth) return ground;
      // Контуры двух обломков после привязки к сетке. У BGAD выломан ещё и угол.
      if (m_id == 738)
      {
        const bool hasNearDeck = along <= -0.1492f && across >= -1.447f;
        const bool hasFarDeck = along >= 0.195f && across >= -1.163f && across <= 1.479f;
        if (!hasNearDeck && !hasFarDeck) return ground;
      }
      if (m_id == 741 && along > -8.0f / 49 && along < 10.0f / 49) return ground;
      return m_ground + height(m_id, along);
    }
  };
}
