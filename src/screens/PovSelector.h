#pragma once

#include <array>
#include <string>

#include "Widgets.h"
#include "core/Profile.h"
#include "core/Worldcraft.h"
#include "rendering/Text.h"

namespace Screens
{
  // Показывает предел разрешения POV и хранит выбор до подтверждения настроек.
  struct PovSelector
  {
    std::array<Button, Core::Profile::povWidths.size()> m_buttons;
    int m_maxWidth = 0;

    void open(SDL_Rect first, int maxWidth)
    {
      m_maxWidth = maxWidth;
      for (size_t i = 0; i < m_buttons.size(); ++i)
      {
        const int width = Core::Profile::povWidths[i];
        m_buttons[i] = Button{first, std::to_string(width) + "×" + std::to_string(width * 9 / 16),
                              Rendering::Text::kGeorgia10B};
        first.x += first.w + 10;
      }
    }

    void draw(SDL_Renderer* renderer, const Theme& theme, Pointer pointer) const
    {
      const SDL_Color ink{0, 0, 0, 255};
      const auto& first = m_buttons.front().rect;
      DrawText(renderer, Rendering::Text::kGeorgia10B, first.x - 20, first.y + 6,
               Core::worldcraft::text("pov_max_resolution"), ink, ink, Align::Right, false);
      for (size_t i = 0; i < m_buttons.size(); ++i)
      {
        const auto& button = m_buttons[i];
        const bool isSelected = Core::Profile::povWidths[i] == m_maxWidth;
        DrawButton(renderer, theme, button, isSelected ? State::Pressed :
                   StateOf(button, pointer.x, pointer.y, pointer.held));
        if (isSelected)
        {
          const auto& rect = button.rect;
          DrawTextIn(renderer, button.font, {rect.x + 4, rect.y, 18, rect.h},
                     "●", theme.focus, theme.focus_shadow);
        }
      }
    }

    bool selectAt(int x, int y)
    {
      for (size_t i = 0; i < m_buttons.size(); ++i)
      {
        if (!Hit(m_buttons[i].rect, x, y)) continue;
        m_maxWidth = Core::Profile::povWidths[i];
        return true;
      }
      return false;
    }
  };
}
