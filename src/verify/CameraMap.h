#pragma once

namespace Core { struct GameSetup; }
namespace ECS { class Simulation; }

namespace Verify
{
  // Создаёт отдельную локальную партию для проверки видов на суше и воде.
  bool initCameraMap(ECS::Simulation& simulation, Core::GameSetup setup);
}
