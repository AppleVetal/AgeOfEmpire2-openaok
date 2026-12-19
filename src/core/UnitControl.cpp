#include "UnitControl.h"

#include <algorithm>
#include <cmath>
#include "CommandQueue.h"
#include "ecs/Combat.h"
#include "ecs/Garrisons.h"
#include "ecs/Monks.h"
#include "ecs/Orders.h"
#include "ecs/Repairs.h"
#include "ecs/Simulation.h"
#include "ecs/TransportCombat.h"
#include "ecs/Vision.h"
#include "ecs/components/Building.h"
#include "ecs/components/Combat.h"
#include "ecs/components/Doppelganger.h"
#include "ecs/components/Identity.h"
#include "ecs/components/Monk.h"
#include "ecs/components/Owner.h"
#include "ecs/components/Resource.h"
#include "ecs/components/Worker.h"

namespace Core
{
  namespace
  {
    namespace c = ECS::Components;
    enum class Action { None, Gather, Repair, Build, Board, Attack, Convert };

    Action actionFor(const entt::registry& registry, entt::entity unit, entt::entity hit)
    {
      if (unit == hit || !registry.valid(hit) || !registry.valid(unit) ||
          registry.any_of<c::Doppelganger>(hit) || !registry.all_of<c::Transform>(hit) ||
          !ECS::Vision::Shows(registry, LocalPlayer(), hit)) return Action::None;
      const auto& at = registry.get<c::Transform>(hit).position;
      if (!ECS::Vision::Visible(registry, LocalPlayer(), Physics::TileOf(at.x), Physics::TileOf(at.y)))
        return Action::None;
      const auto* owner = registry.try_get<c::Owner>(hit);
      const bool isOurs = owner && owner->player_id == LocalPlayer();
      const auto* site = registry.try_get<c::Building>(hit);
      const auto* worker = registry.try_get<c::Worker>(unit);
      if (isOurs && site && site->state == c::BuildingState::UnderConstruction &&
          worker && worker->gatherer < 0 && registry.all_of<c::Identity>(hit)) return Action::Build;
      const auto* resource = registry.try_get<c::Resource>(hit);
      if (resource && resource->current_amount > 0 && (!owner || isOurs || owner->player_id == PLAYER_GAIA) &&
          ECS::Orders::canGather(registry, unit, hit)) return Action::Gather;
      if (ECS::Repairs::CanRepair(registry, unit, hit)) return Action::Repair;
      if (ECS::Garrisons::Accepts(registry, hit, unit)) return Action::Board;
      if (!ECS::Combat::Alive(registry, hit) || ECS::Combat::Friendly(registry, unit, hit)) return Action::None;
      if (registry.all_of<c::Monk>(unit) && ECS::Monks::CanConvert(registry, unit, hit)) return Action::Convert;
      if (registry.all_of<c::Combat>(unit) && (!ECS::transport_combat::hasPassengerWeapons(registry, unit) ||
          ECS::transport_combat::fightingRules(registry, unit))) return Action::Attack;
      return Action::None;
    }

    void act(const entt::registry& registry, entt::entity unit, entt::entity hit, Action action)
    {
      auto& queue = CommandQueue::Get();
      const auto player = LocalPlayer();
      switch (action)
      {
      case Action::Gather: queue.PushCommand(GatherCommand{unit, hit, player}); break;
      case Action::Repair: queue.PushCommand(RepairCommand{{unit}, hit, player}); break;
      case Action::Build:
      {
        const auto& at = registry.get<c::Transform>(hit).position;
        queue.PushCommand(BuildCommand{unit, registry.get<c::Identity>(hit).unit_id,
                                       Physics::TileOf(at.x), Physics::TileOf(at.y), player});
        break;
      }
      case Action::Board: queue.PushCommand(GarrisonCommand{unit, hit, player}); break;
      case Action::Convert:
      case Action::Attack: queue.PushCommand(AttackCommand{unit, hit, player}); break;
      case Action::None: break;
      }
    }
  }

  const char* UnitControl::hint(const entt::registry& registry, entt::entity unit, entt::entity hit, bool isRussian)
  {
    switch (actionFor(registry, unit, hit))
    {
    case Action::Gather: return isRussian ? "E  Собрать" : "E  Gather";
    case Action::Repair: return isRussian ? "E  Починить" : "E  Repair";
    case Action::Build: return isRussian ? "E  Достроить" : "E  Build";
    case Action::Board: return isRussian ? "E  Войти" : "E  Enter";
    case Action::Convert: return isRussian ? "E  Обратить" : "E  Convert";
    case Action::Attack: return isRussian ? "E  Атаковать" : "E  Attack";
    default: return nullptr;
    }
  }

  void UnitControl::key(const SDL_KeyboardEvent& event)
  {
    if (event.repeat) return;
    // Физические клавиши работают и при русской раскладке. Стрелки независимы от WASD.
    constexpr SDL_Scancode keys[] = {SDL_SCANCODE_W, SDL_SCANCODE_D, SDL_SCANCODE_S, SDL_SCANCODE_A,
                                      SDL_SCANCODE_UP, SDL_SCANCODE_RIGHT, SDL_SCANCODE_DOWN, SDL_SCANCODE_LEFT};
    const auto code = event.keysym.scancode;
    for (int i = 0; i < 8; ++i)
    {
      if (code != keys[i]) continue;
      if (event.type == SDL_KEYDOWN) m_keys |= 1u << i;
      else m_keys &= ~(1u << i);
      m_nextTick = 0;
      return;
    }
    if (event.type != SDL_KEYDOWN) return;
    if (code == SDL_SCANCODE_SPACE) m_needStop = true;
    if (code == SDL_SCANCODE_E) m_needAction = true;
  }

  void UnitControl::release()
  {
    if (isMoving()) CommandQueue::Get().PushCommand(StopCommand{m_moving, LocalPlayer()});
    *this = UnitControl{};
  }

  void UnitControl::update(const ECS::Simulation& simulation, entt::entity unit, entt::entity hit, float yaw)
  {
    const auto& registry = simulation.GetRegistry();
    const auto* owner = registry.valid(unit) ? registry.try_get<c::Owner>(unit) : nullptr;
    if (!owner || owner->player_id != LocalPlayer() || !ECS::Combat::Alive(registry, unit) ||
        registry.all_of<c::Building>(unit) || (isMoving() && unit != m_moving))
    {
      release();
      return;
    }
    if (m_needStop)
    {
      m_moving = unit;
      release();
      return;
    }
    if (m_needAction)
    {
      m_needAction = false;
      const auto action = actionFor(registry, unit, hit);
      if (action != Action::None)
      {
        *this = UnitControl{};
        act(registry, unit, hit, action);
        return;
      }
    }
    const int forward = ((m_keys & 0x11) != 0) - ((m_keys & 0x44) != 0);
    const int right = ((m_keys & 0x22) != 0) - ((m_keys & 0x88) != 0);
    if (!forward && !right)
    {
      if (isMoving()) CommandQueue::Get().PushCommand(StopCommand{unit, LocalPlayer()});
      m_moving = entt::null;
      return;
    }
    if (simulation.Tick() < m_nextTick) return;
    // Короткая цель впереди. Маршрут, проходимость, взлёт и столкновения остаются у симуляции.
    const auto& grid = simulation.GetGrid();
    const auto& at = registry.get<c::Transform>(unit).position;
    const float angle = yaw + std::atan2(static_cast<float>(right), static_cast<float>(forward));
    const float x = std::clamp(at.x.ToFloat() + 1.6f * std::cos(angle), 0.0f, static_cast<float>(grid.GetWidth() - 1));
    const float y = std::clamp(at.y.ToFloat() + 1.6f * std::sin(angle), 0.0f, static_cast<float>(grid.GetHeight() - 1));
    CommandQueue::Get().PushCommand(MoveCommand{unit, Fixed32(x), Fixed32(y), LocalPlayer()});
    m_moving = unit;
    m_nextTick = simulation.Tick() + 10;
  }
}
