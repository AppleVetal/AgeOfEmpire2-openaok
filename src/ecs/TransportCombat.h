#pragma once

#include <entt/entt.hpp>
#include "core/Rules.h"

namespace ECS::transport_combat
{
  bool hasPassengerWeapons(const entt::registry& registry, entt::entity entity);
  bool isMoving(const entt::registry& registry, entt::entity entity);
  bool weapon(const entt::registry& registry, entt::entity carrier, entt::entity passenger,
              Core::Rules::UnitRules& result);
  const Core::Rules::UnitRules* fightingRules(const entt::registry& registry, entt::entity entity);
  void refresh(entt::registry& registry, entt::entity entity);
  void refreshAll(entt::registry& registry);
}
