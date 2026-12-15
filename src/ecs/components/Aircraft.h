#pragma once

#include <entt/entt.hpp>
#include "ecs/components/Transform.h"

namespace ECS::Components
{
  enum class AirService { None, Rescue, RescueReturn, Load, Deliver };
  enum class AirMarkerKind { Beacon, Smoke };

  // Хранит состояние полёта, спецприказа, щита и груза.
  struct Aircraft
  {
    bool m_isAirborne = false;
    Core::Fixed32 m_windLeft{};
    Core::Fixed32 m_shield{};
    int32_t m_shieldWait = 0;
    int32_t m_beaconWait = 0;
    AirService m_service = AirService::None;
    entt::entity m_target = entt::null;
    Vector2D m_destination{};
    int32_t m_serviceWait = 0;
    int m_loadResource = -1;
    int m_cargoResource = -1;
    bool m_hasShield = false;
  };

  // Хранит срок действия точки наблюдения или дымовой завесы.
  struct AirMarker
  {
    AirMarkerKind m_kind = AirMarkerKind::Beacon;
    int32_t m_remainingMs = 0;
  };
}
