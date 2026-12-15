#pragma once

#include <entt/entt.hpp>

namespace ECS
{
  class Simulation;
}

namespace ECS::wild_trees
{
  // Размещает нейтральных существ и транспорт после стартовых юнитов игроков.
  void populate(Simulation& simulation);
  // Передаёт присвоенных существ и транспорт под обычное управление игрока.
  void adopt(entt::registry& registry);
}
