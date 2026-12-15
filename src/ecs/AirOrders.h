#pragma once

#include <entt/entt.hpp>
#include "core/AirTransport.h"
#include "core/Command.h"

namespace Physics { class Grid; }

namespace ECS::air_orders
{
  inline constexpr int cargoSeats = 4;
  inline constexpr int cargoAmount = 100;

  bool hasUpgrade(const entt::registry& registry, entt::entity aircraft, Core::air_transport::Kind kind);
  bool isDamaged(const entt::registry& registry, entt::entity aircraft);
  int cargoSpace(const entt::registry& registry, entt::entity aircraft);
  void cancel(entt::registry& registry, entt::entity aircraft);
  bool execute(entt::registry& registry, Physics::Grid& grid, const Core::AirCommand& command);
  void update(entt::registry& registry, const Physics::Grid& grid, int32_t dtMs);
  void smoke(entt::registry& registry, entt::entity aircraft);
  int accuracy(const entt::registry& registry, entt::entity shooter, entt::entity target, int base);
  Core::Fixed32 absorb(entt::registry& registry, entt::entity target, Core::Fixed32 damage);
}
