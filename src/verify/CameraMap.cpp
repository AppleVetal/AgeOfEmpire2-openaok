#include "CameraMap.h"

#include <iostream>
#include <string>
#include "core/ConfigManager.h"
#include "core/FixedMath.h"
#include "core/GameSetup.h"
#include "ecs/ScenarioWorld.h"
#include "ecs/Simulation.h"
#include "ecs/components/Health.h"
#include "ecs/components/Sprite.h"
#include "scenario/Scenario.h"

namespace Verify
{
  namespace
  {
    constexpr int side = 156;
    constexpr int coast = 118;
    constexpr int townX = 72;
    constexpr int townY = 107;

    bool isShip(const Core::Rules::UnitRules& unit)
    {
      // Классы DAT для торговых, транспортных, рыболовных, военных и абордажных судов.
      return unit.type == Core::Rules::UnitType::Creatable &&
        (unit.cls == 2 || unit.cls == 20 || unit.cls == 21 || unit.cls == 22 || unit.cls == 53);
    }

    bool isStructure(const Core::Rules::UnitRules& unit)
    {
      // Управляющие объекты, обломки, упакованные машины и дочерние части не ставим отдельно.
      return Core::Rules::IsBuilding(unit) && unit.stack_unit < 0 && unit.cls != 11 && unit.cls != 51 &&
             unit.cls != 54 && (unit.head_unit < 0 || unit.annex_count > 0);
    }
  }

  bool initCameraMap(ECS::Simulation& simulation, Core::GameSetup setup)
  {
    namespace c = ECS::Components;
    setup.map_size = side;
    setup.reveal = Core::Reveal::AllVisible;
    setup.victory = Core::VictoryKind::Conquest;
    setup.population_limit = 200;
    setup.record = false;
    setup.players[1].active = setup.players[2].active = true;
    setup.players[1].computer = setup.players[2].computer = false;
    Scenario::File file;
    file.width = file.height = side;
    file.terrain.resize(side * side);
    file.elevation.resize(side * side);
    file.players[1].stance[2] = file.players[2].stance[1] = 3;
    auto& player = file.players[1];
    player.wood = player.food = player.gold = player.stone = 20000;
    // Сценарий поворачивается при загрузке. Дороги между рядами ведут к порту.
    for (int y = 0; y < side; ++y)
    {
      for (int x = 0; x < side; ++x)
      {
        const int row = side - 1 - x;
        const bool isRoad = (row < 100 || (y > 92 && row < coast - 1)) && (y % 10 == 3 || row % 10 == 3);
        file.terrain[y * side + x] = row >= coast ? 1 : row == coast - 1 ? 2 : isRoad ? 6 : 0;
      }
    }
    simulation.InitFromFile(setup, file);
    auto& registry = simulation.GetRegistry();
    auto& grid = simulation.GetGrid();
    auto& cfg = Core::ConfigManager::Get();
    bool isOk = true;
    auto place = [&](int id, int x, int y, Core::PlayerId owner = 1)
    {
      const auto entity = ECS::ScenarioWorld::Place(registry, grid, id, owner,
        {Core::Fixed32(x), Core::Fixed32(y)}, {}, 0);
      if (entity == entt::null)
      {
        std::cerr << "[CameraMap] Cannot place id=" << id << " x=" << x << " y=" << y << std::endl;
        isOk = false;
      }
      return entity;
    };

    const auto& units = Core::Rules::Get().units;
    int buildings = 0, docks = 0, ships = 0, slot = 0;
    const int centre = cfg.GetUnitIdByName("RTWC");
    for (int id = 0; id < static_cast<int>(units.size()); ++id)
    {
      const auto& unit = units[id];
      if (!unit.valid) continue;
      if (isShip(unit))
      {
        place(id, 12 + 7 * (ships % 20), coast + 6 + 6 * (ships / 20));
        ++ships;
      }
      else if (isStructure(unit))
      {
        const auto name = cfg.GetUnitDatName(id);
        if (id == centre)
        {
          const auto town = place(id, townX, townY);
          if (town != entt::null && registry.all_of<c::Health>(town))
            registry.get<c::Health>(town).current_hp /= 4;
        }
        else if (name == "CSTL") place(id, 98, 108);
        else if (name == "WCTW") place(id, 106, 111);
        else if (name.compare(0, 4, "DOCK") == 0 || name == "PORT" || name == "FTRAP")
        {
          place(id, 45 + 11 * docks, coast + 1);
          ++docks;
        }
        else
        {
          place(id, 8 + 10 * (slot % 14), 98 - 10 * (slot / 14));
          ++slot;
        }
        ++buildings;
      }
    }
    auto spawn = [&](const char* name, int dx, int dy)
    {
      const auto entity = place(cfg.GetUnitIdByName(name), townX + dx, townY + dy);
      if (entity != entt::null)
      {
        if (auto* sprite = registry.try_get<c::Sprite>(entity))
          sprite->heading = Core::FixedMath::HeadingOf(Core::Direction::North);
      }
      return entity;
    };
    spawn("SCOUT", 5, 5);
    spawn("VMBAS", 3, 6);
    spawn("ARCHR", 7, 4);
    spawn("WALKTREE", 1, 6);
    spawn("GORYNYCH", 8, 2);
    spawn("air_dirigible", 10, 1);
    // Две страницы номеров в поле зрения разведчика и неполное здоровье для проверки шкал.
    for (int i = 0; i < 8; ++i)
    {
      const auto soldier = spawn("ARCHR", 7 - i, i - 2);
      if (soldier != entt::null)
      {
        auto& hp = registry.get<c::Health>(soldier);
        hp.current_hp = std::max(1, hp.max_hp * (i + 2) / 10);
      }
    }
    // Вторая точка сравнения. Замок и башня стоят возле прямых дорог.
    spawn("KNGHT", 108 - townX, 116 - townY);
    const auto house = spawn("HOUS", -4, 4);
    if (house != entt::null && registry.all_of<c::Health>(house))
      registry.get<c::Health>(house).current_hp /= 2;
    place(cfg.GetUnitIdByName("GOLDM"), townX + 1, townY + 4, Core::PLAYER_GAIA);
    place(cfg.GetUnitIdByName("HOUS"), townX + 15, townY + 4, 2);
    place(cfg.GetUnitIdByName("RTWC"), side - 7, 7, 2);
    simulation.player_starts = {{townX + 5, townY + 5}, {side - 7, 7}};
    simulation.CalculateVision();
    std::cout << "[CameraMap] buildings=" << buildings << " ships=" << ships << " shore=" << coast
              << " ready=" << isOk << std::endl;
    return isOk;
  }
}
