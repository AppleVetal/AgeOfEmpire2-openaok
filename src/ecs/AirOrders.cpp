#include "ecs/AirOrders.h"

#include <algorithm>
#include <vector>

#include "core/FixedMath.h"
#include "core/Rules.h"
#include "ecs/Combat.h"
#include "ecs/Diplomacy.h"
#include "ecs/Flight.h"
#include "ecs/Garrisons.h"
#include "ecs/Market.h"
#include "ecs/Players.h"
#include "ecs/Techs.h"
#include "ecs/components/Building.h"
#include "ecs/components/Duty.h"
#include "ecs/components/Garrison.h"
#include "ecs/components/Owner.h"
#include "ecs/components/Path.h"
#include "ecs/components/Sight.h"
#include "ecs/components/Waypoints.h"
#include "physics/Grid.h"

namespace ECS::air_orders
{
  namespace
  {
    namespace c = Components;
    namespace r = Core::Rules;
    using Core::Fixed32;
    using Core::air_transport::Kind;

    constexpr int workshopReach = 6;
    constexpr int rescueReach = 4;
    constexpr int emergencyReach = 8;
    constexpr int precisionReach = 2;
    constexpr int beaconReach = 6;
    constexpr int beaconSight = 5;
    constexpr int beaconDurationMs = 25000;
    constexpr int beaconCooldownMs = 30000;
    constexpr int smokeDurationMs = 6000;
    constexpr int smokeReach = 3;
    constexpr int smokeAccuracyPenalty = 25;
    constexpr int shieldPoints = 40;
    constexpr int shieldRechargeMs = 20000;
    constexpr int rescueWaitMs = 30000;

    Core::PlayerId ownerOf(const entt::registry& registry, entt::entity unit)
    {
      if (!registry.valid(unit)) return Core::PLAYER_GAIA;
      const auto* owner = registry.try_get<c::Owner>(unit);
      return owner != nullptr ? owner->player_id : Core::PLAYER_GAIA;
    }

    bool isKind(const entt::registry& registry, entt::entity aircraft, Kind kind)
    {
      if (!registry.valid(aircraft)) return false;
      const auto* identity = registry.try_get<c::Identity>(aircraft);
      return identity != nullptr && identity->unit_id == Core::air_transport::unitOf(kind);
    }

    bool isSamePoint(c::Vector2D first, c::Vector2D second)
    {
      return first.x == second.x && first.y == second.y;
    }

    Fixed32 distance(c::Vector2D first, c::Vector2D second)
    {
      return Core::FixedMath::Distance(first.x - second.x, first.y - second.y);
    }

    bool isCargoResource(int resource)
    {
      return resource == r::Res::Food || resource == r::Res::Wood ||
        resource == r::Res::Gold || resource == r::Res::Stone;
    }

    void marker(entt::registry& registry, Core::PlayerId owner, c::Vector2D at, c::AirMarkerKind kind)
    {
      const bool isBeacon = kind == c::AirMarkerKind::Beacon;
      const auto entity = registry.create();
      registry.emplace<c::Transform>(entity, at, at);
      registry.emplace<c::Owner>(entity, owner);
      registry.emplace<c::AirMarker>(entity, kind, isBeacon ? beaconDurationMs : smokeDurationMs);
      if (isBeacon) registry.emplace<c::Sight>(entity, beaconSight);
    }

    bool isWorkshop(const entt::registry& registry, entt::entity entity, Core::PlayerId owner)
    {
      if (!Combat::Alive(registry, entity) || ownerOf(registry, entity) != owner) return false;
      const auto* identity = registry.try_get<c::Identity>(entity);
      const auto* building = registry.try_get<c::Building>(entity);
      return identity != nullptr && identity->unit_id == Core::air_transport::workshop &&
        building != nullptr && building->state == c::BuildingState::Complete;
    }

    std::optional<c::Vector2D> workshopLanding(const entt::registry& registry, const Physics::Grid& grid,
                                               entt::entity aircraft)
    {
      const auto owner = ownerOf(registry, aircraft);
      const auto origin = registry.get<c::Transform>(aircraft).position;
      std::optional<c::Vector2D> best;
      Fixed32 nearest{};
      entt::entity bestWorkshop = entt::null;
      for (const auto entity : registry.view<const c::Building, const c::Transform>())
      {
        if (!isWorkshop(registry, entity, owner)) continue;
        const auto at = registry.get<c::Transform>(entity).position;
        const auto gap = distance(origin, at);
        if (best && (gap > nearest || (gap == nearest && entity > bestWorkshop))) continue;
        const auto destination = Garrisons::AirLandingSite(registry, grid, aircraft, at, workshopReach);
        if (!destination) continue;
        best = destination;
        bestWorkshop = entity;
        nearest = gap;
      }
      return best;
    }

    bool isServiceMarket(const entt::registry& registry, entt::entity market,
                         Core::PlayerId owner, bool isLoading)
    {
      const auto marketOwner = ownerOf(registry, market);
      if (marketOwner == Core::PLAYER_GAIA || !Combat::Alive(registry, market) ||
          !Market::IsMarket(registry, market, marketOwner)) return false;
      return isLoading ? marketOwner == owner :
        marketOwner != owner && Diplomacy::Allied(registry, owner, marketOwner);
    }

    bool canLoad(const entt::registry& registry, entt::entity aircraft, int resource)
    {
      const auto* player = Players::Find(registry, ownerOf(registry, aircraft));
      return player != nullptr && isCargoResource(resource) &&
        Players::Resource(*player, resource) >= Fixed32(cargoAmount) &&
        Garrisons::Capacity(registry, aircraft) - Garrisons::Count(registry, aircraft) >= cargoSeats &&
        cargoSpace(registry, aircraft) == 0;
    }

    void begin(c::Aircraft& aircraft, c::AirService service, entt::entity target,
               c::Vector2D destination, int resource = -1)
    {
      aircraft.m_service = service;
      aircraft.m_target = target;
      aircraft.m_destination = destination;
      aircraft.m_serviceWait = service == c::AirService::Rescue ? rescueWaitMs : 0;
      aircraft.m_loadResource = resource;
    }

    void rescueStep(entt::registry& registry, const Physics::Grid& grid, entt::entity aircraft,
                    c::Aircraft& state, int32_t dtMs)
    {
      const auto target = state.m_target;
      const auto* aboard = registry.valid(target) ? registry.try_get<c::Garrisoned>(target) : nullptr;
      if (aboard != nullptr && aboard->building == aircraft)
      {
        const auto destination = workshopLanding(registry, grid, aircraft);
        if (!destination || !Garrisons::LandAircraft(registry, grid, aircraft, *destination, false))
        {
          cancel(registry, aircraft);
          return;
        }
        begin(state, c::AirService::RescueReturn, entt::null, *destination);
        return;
      }
      const auto* boarding = registry.valid(target) ? registry.try_get<c::Boarding>(target) : nullptr;
      if (!registry.all_of<c::Landing>(aircraft)) state.m_serviceWait -= dtMs;
      if (boarding == nullptr || boarding->building != aircraft || state.m_serviceWait <= 0)
      {
        registry.remove<c::Landing>(aircraft);
        registry.remove<c::Path>(aircraft);
        cancel(registry, aircraft);
      }
    }
  }

  bool hasUpgrade(const entt::registry& registry, entt::entity aircraft, Kind kind)
  {
    return isKind(registry, aircraft, kind) &&
      Techs::Researched(registry, Players::RulesPlayer(registry, aircraft), Core::air_transport::researchOf(kind));
  }

  bool isDamaged(const entt::registry& registry, entt::entity aircraft)
  {
    if (!registry.valid(aircraft) || !registry.all_of<c::Aircraft>(aircraft)) return false;
    const auto* health = registry.try_get<c::Health>(aircraft);
    return health != nullptr && health->current_hp > 0 && health->current_hp * 4 <= health->max_hp;
  }

  int cargoSpace(const entt::registry& registry, entt::entity aircraft)
  {
    if (!registry.valid(aircraft)) return 0;
    const auto* state = registry.try_get<c::Aircraft>(aircraft);
    return state != nullptr && state->m_cargoResource >= 0 ? cargoSeats : 0;
  }

  void cancel(entt::registry& registry, entt::entity aircraft)
  {
    if (!registry.valid(aircraft)) return;
    auto* state = registry.try_get<c::Aircraft>(aircraft);
    if (state == nullptr) return;
    if (state->m_service == c::AirService::Rescue && registry.valid(state->m_target))
    {
      const auto* boarding = registry.try_get<c::Boarding>(state->m_target);
      if (boarding != nullptr && boarding->building == aircraft)
      {
        registry.remove<c::Boarding>(state->m_target);
        registry.remove<c::Path>(state->m_target);
      }
    }
    state->m_service = c::AirService::None;
    state->m_target = entt::null;
    state->m_destination = {};
    state->m_serviceWait = 0;
    state->m_loadResource = -1;
  }

  bool execute(entt::registry& registry, Physics::Grid& grid, const Core::AirCommand& command)
  {
    const auto aircraft = command.aircraft;
    if (command.player == Core::PLAYER_GAIA || ownerOf(registry, aircraft) != command.player ||
        !Combat::Alive(registry, aircraft)) return false;
    auto* state = registry.try_get<c::Aircraft>(aircraft);
    if (state == nullptr) return false;
    const auto at = registry.get<c::Transform>(aircraft).position;
    switch (command.action)
    {
    case Core::AirAction::Beacon:
    {
      const c::Vector2D target{command.x, command.y};
      if (!isKind(registry, aircraft, Kind::Balloon) || !state->m_isAirborne || state->m_beaconWait > 0 ||
          !grid.InBounds(Physics::TileOf(target.x), Physics::TileOf(target.y)) ||
          distance(at, target) > Fixed32(beaconReach)) return false;
      state->m_beaconWait = beaconCooldownMs;
      marker(registry, command.player, target, c::AirMarkerKind::Beacon);
      return true;
    }
    case Core::AirAction::Emergency:
    {
      if (!state->m_isAirborne || !isDamaged(registry, aircraft)) return false;
      const auto landing = Garrisons::AirLandingSite(registry, grid, aircraft, at, emergencyReach);
      if (!landing || !Garrisons::LandAircraft(registry, grid, aircraft, *landing, false)) return false;
      cancel(registry, aircraft);
      return true;
    }
    case Core::AirAction::Precision:
    {
      if (!isKind(registry, aircraft, Kind::Platform) ||
          !grid.InBounds(Physics::TileOf(command.x), Physics::TileOf(command.y))) return false;
      const c::Vector2D near{command.x, command.y};
      const auto landing = Garrisons::AirLandingSite(registry, grid, aircraft, near, precisionReach);
      if (!landing || distance(*landing, near) > Fixed32(precisionReach) ||
          !Garrisons::LandAircraft(registry, grid, aircraft, *landing, false)) return false;
      cancel(registry, aircraft);
      return true;
    }
    case Core::AirAction::Rescue:
    {
      if (!isKind(registry, aircraft, Kind::Carpet) || Garrisons::Count(registry, aircraft) != 0 ||
          !Garrisons::Accepts(registry, aircraft, command.target)) return false;
      const auto& health = registry.get<c::Health>(command.target);
      if (health.current_hp >= health.max_hp || !workshopLanding(registry, grid, aircraft)) return false;
      const auto near = registry.get<c::Transform>(command.target).position;
      const auto destination = Garrisons::AirLandingSite(registry, grid, aircraft, near, rescueReach, command.target);
      if (!destination || !Garrisons::LandAircraft(registry, grid, aircraft, *destination, true)) return false;
      cancel(registry, aircraft);
      if (!Garrisons::Send(registry, command.target, aircraft)) return false;
      registry.remove<c::Duty, c::Waypoints>(command.target);
      begin(*state, c::AirService::Rescue, command.target, *destination);
      return true;
    }
    case Core::AirAction::Load:
    case Core::AirAction::Deliver:
    {
      const bool isLoading = command.action == Core::AirAction::Load;
      if (!isKind(registry, aircraft, Kind::Dirigible) ||
          !isServiceMarket(registry, command.target, command.player, isLoading)) return false;
      if (isLoading ? !canLoad(registry, aircraft, command.resource) : state->m_cargoResource < 0) return false;
      const auto near = registry.get<c::Transform>(command.target).position;
      const auto destination = Garrisons::AirLandingSite(registry, grid, aircraft, near, workshopReach);
      if (!destination || !Garrisons::LandAircraft(registry, grid, aircraft, *destination, true)) return false;
      cancel(registry, aircraft);
      begin(*state, isLoading ? c::AirService::Load : c::AirService::Deliver,
            command.target, *destination, command.resource);
      return true;
    }
    }
    return false;
  }

  void update(entt::registry& registry, const Physics::Grid& grid, int32_t dtMs)
  {
    auto markers = registry.view<c::AirMarker>();
    for (const auto entity : markers)
      if ((markers.get<c::AirMarker>(entity).m_remainingMs -= dtMs) <= 0) registry.destroy(entity);

    auto aircraft = registry.view<c::Aircraft, const c::Transform>();
    for (const auto entity : aircraft)
    {
      auto& state = aircraft.get<c::Aircraft>(entity);
      if (!Combat::Alive(registry, entity))
      {
        cancel(registry, entity);
        continue;
      }
      state.m_beaconWait = std::max(0, state.m_beaconWait - dtMs);
      if (state.m_shieldWait > 0)
      {
        state.m_shieldWait = std::max(0, state.m_shieldWait - dtMs);
        if (state.m_shieldWait == 0) state.m_shield = Fixed32(shieldPoints);
      }
      if (state.m_service == c::AirService::None) continue;
      if (state.m_service == c::AirService::Rescue)
      {
        rescueStep(registry, grid, entity, state, dtMs);
        continue;
      }
      if (registry.all_of<c::Landing>(entity)) continue;
      if (state.m_service != c::AirService::RescueReturn && !state.m_isAirborne &&
          isSamePoint(aircraft.get<const c::Transform>(entity).position, state.m_destination))
      {
        const auto owner = ownerOf(registry, entity);
        const bool isLoading = state.m_service == c::AirService::Load;
        if (isServiceMarket(registry, state.m_target, owner, isLoading))
        {
          if (isLoading && canLoad(registry, entity, state.m_loadResource))
          {
            auto& player = *Players::Find(registry, owner);
            Players::AddResource(player, state.m_loadResource, Fixed32(-cargoAmount));
            state.m_cargoResource = state.m_loadResource;
          }
          else if (!isLoading && state.m_cargoResource >= 0)
          {
            if (auto* receiver = Players::Find(registry, ownerOf(registry, state.m_target)))
            {
              Players::AddResource(*receiver, state.m_cargoResource, Fixed32(cargoAmount));
              state.m_cargoResource = -1;
            }
          }
        }
      }
      cancel(registry, entity);
    }
  }

  void smoke(entt::registry& registry, entt::entity aircraft)
  {
    if (!isKind(registry, aircraft, Kind::Longboat)) return;
    marker(registry, ownerOf(registry, aircraft), registry.get<c::Transform>(aircraft).position, c::AirMarkerKind::Smoke);
  }

  int accuracy(const entt::registry& registry, entt::entity shooter, entt::entity target, int base)
  {
    if (flight::isFlying(registry, target)) return base;
    const auto targetOwner = ownerOf(registry, target);
    const auto shooterOwner = ownerOf(registry, shooter);
    const auto at = registry.get<c::Transform>(target).position;
    const auto markers = registry.view<const c::AirMarker, const c::Owner, const c::Transform>();
    for (const auto e : markers)
    {
      if (markers.get<const c::AirMarker>(e).m_kind != c::AirMarkerKind::Smoke) continue;
      const auto owner = markers.get<const c::Owner>(e).player_id;
      if (!Diplomacy::Allied(registry, targetOwner, owner) ||
          Diplomacy::StanceOf(registry, shooterOwner, owner) != Diplomacy::Stance::Enemy) continue;
      if (distance(at, markers.get<const c::Transform>(e).position) <= Fixed32(smokeReach))
        return std::max(0, base - smokeAccuracyPenalty);
    }
    return base;
  }

  Fixed32 absorb(entt::registry& registry, entt::entity target, Fixed32 damage)
  {
    auto* state = registry.try_get<c::Aircraft>(target);
    if (state == nullptr || damage <= Fixed32(0) || !hasUpgrade(registry, target, Kind::Platform))
      return damage;
    if (!state->m_hasShield)
    {
      state->m_hasShield = true;
      state->m_shield = Fixed32(shieldPoints);
    }
    state->m_shieldWait = shieldRechargeMs;
    const auto blocked = std::min(state->m_shield, damage);
    state->m_shield = state->m_shield - blocked;
    return damage - blocked;
  }
}
