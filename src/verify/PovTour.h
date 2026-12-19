#pragma once

#include <SDL2/SDL.h>
#include <entt/entt.hpp>
#include <algorithm>
#include <array>
#include <fstream>
#include <iostream>
#include <string>
#include <vector>

#include "ecs/components/Identity.h"
#include "ecs/components/Owner.h"
#include "ecs/components/Transform.h"

namespace Verify
{
  // В тестовой сборке проводит камеру по списку зданий и сохраняет фактический буфер POV.
  class PovTour
  {
  public:
    PovTour()
    {
      if (SDL_getenv("OPENAOK_POV_RECORD"))
      {
        m_log.open("pov-catalog/tour/input.csv");
        if (m_log) m_log << "frame,ms,unit,x,y,yaw,offset,health,alt,page,choices" << std::endl;
        return;
      }
      if (!SDL_getenv("OPENAOK_POV_TOUR")) return;
      std::ifstream order("pov-catalog/tour/ids.txt");
      int id = 0;
      while (order >> id && id > 0 && m_ids.size() < 512) m_ids.push_back(id);
      m_log.open("pov-catalog/tour/times.csv");
      if (m_ids.empty() || !m_log)
      {
        std::cerr << "[PovTour] Cannot open tour files" << std::endl;
        m_ids.clear();
        return;
      }
      m_video = SDL_getenv("OPENAOK_POV_VIDEO") != nullptr;
      m_log << (m_video ? "id,frame,art,ms" : "id,angle,art,ms") << std::endl;
    }

    // Ограниченная запись реальных кадров и ввода без изменения времени симуляции.
    void record(SDL_Surface* pixels, Uint64 now, entt::entity unit, SDL_FPoint at, float yaw, float offset,
                bool health, bool alt, std::size_t page, std::size_t choices)
    {
      if (!m_ids.empty() || !m_log.is_open() || !m_log || m_step >= 900) return;
      const std::string name = std::to_string(10000 + m_step);
      if (SDL_SaveBMP(pixels, ("pov-catalog/tour/" + name + ".bmp").c_str()) != 0)
      {
        std::cerr << "[PovTour] " << SDL_GetError() << std::endl;
        m_log.close();
        return;
      }
      m_log << name << ',' << now << ',' << entt::to_integral(unit) << ',' << at.x << ',' << at.y
            << ',' << yaw << ',' << offset << ',' << health << ',' << alt << ',' << page << ',' << choices << std::endl;
      ++m_step;
    }

    bool active() const { return m_index < m_ids.size(); }
    bool video() const { return active() && m_video; }
    Uint64 animationMs(Uint64 now) const { return video() ? m_step * 40 : now; }
    float angle() const
    {
      if (!video()) return static_cast<float>(m_angles[m_step]);
      return 180.0f - 90.0f * transition(245, 305);
    }
    float rise() const { return transition(325, 385); }
    int id() const { return m_ids[m_index]; }

    entt::entity target(const entt::registry& registry)
    {
      namespace c = ECS::Components;
      m_begin = SDL_GetPerformanceCounter();
      m_art = -1;
      const auto view = registry.view<const c::Identity, const c::Transform, const c::Owner>();
      for (auto entity : view)
      {
        if (view.get<const c::Identity>(entity).unit_id == m_ids[m_index] &&
            view.get<const c::Owner>(entity).player_id == 1) return entity;
      }
      std::cerr << "[PovTour] Missing entity id=" << m_ids[m_index] << std::endl;
      return entt::null;
    }

    void drawn(int id) { m_art = id; }

    bool capture(SDL_Surface* surface)
    {
      if (!active()) return true;
      const double ms = 1000.0 * (SDL_GetPerformanceCounter() - m_begin) / SDL_GetPerformanceFrequency();
      const int id = m_ids[m_index];
      const std::string name = m_video ? std::to_string(10000 + m_index * frames + m_step) :
                               std::to_string(id) + "-" + std::to_string(m_angles[m_step]);
      const std::string path = "pov-catalog/tour/" + name + ".bmp";
      if (SDL_SaveBMP(surface, path.c_str()) != 0) return false;
      m_log << id << ',' << (m_video ? static_cast<int>(m_step) : m_angles[m_step])
            << ',' << m_art << ',' << ms << std::endl;
      if (++m_step == (m_video ? frames : m_angles.size()))
      {
        m_step = 0;
        ++m_index;
        std::cout << "[PovTour] " << m_index << "/" << m_ids.size() << " id=" << id << std::endl;
      }
      return true;
    }

  private:
    // 16 секунд при 25 кадрах/с. Полный оборот анфас, профиль и подъём над валом.
    static constexpr std::size_t frames = 400;
    bool m_video = false;

    float transition(float start, float end) const
    {
      const float t = std::clamp((static_cast<float>(m_step) - start) / (end - start), 0.0f, 1.0f);
      return t * t * (3.0f - 2.0f * t);
    }

    static constexpr std::array<int, 9> m_angles{0, 45, 90, 135, 180, 225, 270, 315, 360};
    std::vector<int> m_ids;
    std::ofstream m_log;
    std::size_t m_index = 0;
    std::size_t m_step = 0;
    int m_art = -1;
    Uint64 m_begin = 0;
  };
}
