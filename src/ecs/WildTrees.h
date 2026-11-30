#pragma once

#include <entt/entt.hpp>

namespace ECS
{
  class Simulation;
}

namespace ECS::wild_trees
{
  // Places neutral walking trees, Gorynyches and Trojan horses after starting units.
  void populate(Simulation& simulation);
  // A claimed creature becomes a normal soldier, with no further herding.
  void adopt(entt::registry& registry);
}
