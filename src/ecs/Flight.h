#pragma once

#include <entt/entt.hpp>
#include "core/AirTransport.h"
#include "core/Gorynych.h"
#include "ecs/components/Aircraft.h"
#include "ecs/components/Identity.h"
#include "ecs/components/Health.h"
#include "ecs/components/Mortal.h"
#include "ecs/components/Sprite.h"

namespace ECS::flight
{
  inline bool canFly(const entt::registry& registry, entt::entity entity)
  {
    const auto* identity = registry.try_get<Components::Identity>(entity);
    return identity != nullptr &&
      (Core::gorynych::isUnit(identity->unit_id) || Core::air_transport::isUnit(identity->unit_id)) &&
      registry.all_of<Components::Health>(entity) &&
      !registry.any_of<Components::Dying, Components::Corpse>(entity);
  }

  inline bool isFlying(const entt::registry& registry, entt::entity entity)
  {
    if (!canFly(registry, entity)) return false;
    const auto* aircraft = registry.try_get<Components::Aircraft>(entity);
    return aircraft == nullptr || aircraft->m_isAirborne;
  }

  inline int lift(const entt::registry& registry, entt::entity entity)
  {
    if (!isFlying(registry, entity)) return 0;
    return registry.all_of<Components::Aircraft>(entity) ? Core::air_transport::flightLift : Core::gorynych::flightLift;
  }

  inline void setAirborne(entt::registry& registry, entt::entity entity, bool isAirborne)
  {
    registry.get<Components::Aircraft>(entity).m_isAirborne = isAirborne;
    if (auto* sprite = registry.try_get<Components::Sprite>(entity))
      sprite->lift_px = isAirborne ? Core::air_transport::flightLift : 0;
  }
}
