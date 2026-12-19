#pragma once

#include <SDL2/SDL.h>
#include <entt/entt.hpp>
#include <cstdint>

namespace ECS { class Simulation; }

namespace Core
{
  // Преобразует ввод окна камеры в обычные приказы одному юниту.
  class UnitControl
  {
  public:
    void key(const SDL_KeyboardEvent& event);
    void update(const ECS::Simulation& simulation, entt::entity unit, entt::entity hit, float yaw);
    void release();
    int steering() const { return ((m_keys & 0x22) != 0) - ((m_keys & 0x88) != 0); }
    bool isDriving() const { return isMoving() || m_keys != 0; }
    bool isMoving() const { return m_moving != entt::null; }
    static const char* hint(const entt::registry& registry, entt::entity unit, entt::entity hit, bool isRussian);

  private:
    entt::entity m_moving = entt::null;
    uint64_t m_nextTick = 0;
    uint8_t m_keys = 0;
    bool m_needStop = false;
    bool m_needAction = false;
  };
}
