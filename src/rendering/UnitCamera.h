#pragma once

#include <memory>
#include <vector>
#include <entt/entt.hpp>
#include <SDL2/SDL.h>

namespace ECS { class Simulation; }
namespace HAL { class Window; }

namespace Rendering
{
  class PovTerrain;

  // Ведёт окна юнитов одной партии и направляет ввод в активное окно.
  class UnitCamera
  {
  public:
    UnitCamera(HAL::Window& mainWindow, bool isRussian);
    ~UnitCamera();

    bool handleEvent(const SDL_Event& event, const ECS::Simulation& simulation, bool allowToggle);
    void update(const ECS::Simulation& simulation, bool allowCommands);
    void draw(const ECS::Simulation& simulation, float alpha);
    void followSelection();
    void close();

  private:
    struct Frame;
    struct View;
    void open(entt::entity unit);
    void openSelection(const entt::registry& registry);
    void remove(View& view);
    bool drawView(View& view, const ECS::Simulation& simulation, float alpha);
    void reportError(const char* operation);

    HAL::Window& m_mainWindow;
    bool m_isRussian;
    std::unique_ptr<PovTerrain> m_terrain;
    std::vector<std::unique_ptr<View>> m_views;
    std::vector<std::unique_ptr<Frame>> m_frames;
  };
}
