#include "core/AirTransport.h"

#include <algorithm>
#include <array>

#include "core/ConfigManager.h"
#include "core/Command.h"
#include "core/Rules.h"
#include "core/Worldcraft.h"
#include "hal/SlpFile.h"

namespace Core::air_transport
{
  namespace
  {
    // Определяет игровые параметры одного вида воздушного транспорта.
    struct Design
    {
      const char* m_name;
      int m_seats;
      int m_hp;
      int m_speedTenths;
      int m_wood;
      int m_gold;
      int m_seconds;
      const char* m_research;
      int m_researchWood;
      int m_researchGold;
    };

    constexpr std::array<Design, unitCount> designs{{
      {"air_balloon", 4, 140, 11, 120, 45, 35, "air_scout_upgrade", 100, 75},
      {"air_twin_balloon", 8, 240, 10, 180, 70, 45, "air_gondola_upgrade", 150, 100},
      {"air_dirigible", 12, 340, 14, 275, 130, 65, "air_armour_upgrade", 175, 125},
      {"air_carpet", 2, 90, 21, 75, 65, 25, "air_wind_upgrade", 100, 100},
      {"air_longboat", 8, 260, 16, 200, 105, 50, "air_volley_upgrade", 150, 125},
      {"air_platform", 10, 320, 12, 240, 140, 55, "air_shield_upgrade", 150, 175},
    }};

    std::vector<Rules::EffectCommand> researchEffects(Kind kind)
    {
      const int id = unitOf(kind);
      const auto add = [id](int attribute, int value)
      {
        return Rules::EffectCommand{Rules::EffectType::AddAttribute, id, -1, attribute, Fixed32(value), value};
      };
      switch (kind)
      {
      case Kind::TwinBalloon:
        return {add(Rules::Attribute::GarrisonCapacity, 2),
                {Rules::EffectType::MultiplyAttribute, id, -1, Rules::Attribute::Speed, Fixed32(9) / Fixed32(10)}};
      case Kind::Dirigible:
        return {add(Rules::Attribute::Armour, 3 * 256 + 2)};
      default:
        return {};
      }
    }
  }

  const char* actionText(AirAction action, int resource)
  {
    switch (action)
    {
    case AirAction::Rescue: return "air_rescue";
    case AirAction::Beacon: return "air_beacon";
    case AirAction::Deliver: return "air_deliver";
    case AirAction::Emergency: return "air_emergency";
    case AirAction::Precision: return "air_precision";
    case AirAction::Load:
      switch (resource)
      {
      case Rules::Res::Food: return "air_load_food";
      case Rules::Res::Wood: return "air_load_wood";
      case Rules::Res::Stone: return "air_load_stone";
      case Rules::Res::Gold: return "air_load_gold";
      default: return "air_cargo_menu";
      }
    }
    return "air_menu";
  }

  bool load(std::string& error)
  {
    // Цивилизации указывают 102 в CastleAgeTech, независимо от внутреннего имени технологии.
    constexpr int castleAge = 102;
    constexpr int researchSeconds = 45;
    constexpr int ram = 35;
    constexpr int frameMs = 120;
    constexpr int layer = 20;
    constexpr int directions = 8;
    constexpr std::size_t storedDirections = directions / 2 + 1;
    constexpr int stillSequence = 2;
    auto& config = ConfigManager::Get();
    const auto* source = Rules::Unit(ram);
    HAL::DrsArchive archive;
    if (source == nullptr || !HAL::DrsOpen(archivePath, archive) || archive.entries.size() != unitCount)
    {
      error = "Air transport requires a siege template and its six native graphics";
      return false;
    }
    const auto base = *source;
    for (int i = 0; i < unitCount; ++i)
    {
      const int id = firstUnit + i;
      const int research = firstResearch + i;
      const int graphic = graphicOf(id);
      const auto headers = HAL::SlpReadHeaders(archive, static_cast<uint32_t>(graphic));
      if (Rules::Unit(id) || Rules::Tech(research) || !config.GetUnitDatName(id).empty() ||
          config.GetUnitIdByName(designs[i].m_name) >= 0 || config.GetGraphic(graphic).Valid() ||
          headers.size() != storedDirections ||
          std::any_of(headers.begin(), headers.end(), [](const auto& header)
          {
            return header.width == 0 || header.width > 512 || header.height == 0 || header.height > 512;
          }))
      {
        error = "Invalid air transport unit or graphic: " + std::to_string(id);
        return false;
      }
    }
    for (int i = 0; i < unitCount; ++i)
    {
      const auto& design = designs[i];
      const int id = firstUnit + i;
      const int graphic = graphicOf(id);
      auto unit = base;
      unit.hp = design.m_hp;
      unit.speed = Fixed32(design.m_speedTenths) / Fixed32(10);
      unit.los = Fixed32(6);
      unit.standing_graphic = unit.walking_graphic = unit.attack_graphic = graphic;
      unit.dead_unit = unit.dying_graphic = -1;
      unit.damage_graphic_count = unit.attack_count = unit.task_count = unit.combat_level = 0;
      unit.projectile = -1;
      unit.search_radius = {};
      unit.garrison = design.m_seats;
      unit.garrison_heal = {};
      unit.armour_count = 2;
      unit.armours[0] = {4, 0};
      unit.armours[1] = {3, 0};
      unit.cost_count = 3;
      unit.costs[0] = {Rules::Res::Wood, static_cast<int16_t>(design.m_wood), true};
      unit.costs[1] = {Rules::Res::Gold, static_cast<int16_t>(design.m_gold), true};
      unit.costs[2] = {Rules::Res::PopulationHeadroom, 1, false};
      unit.train_loc = workshop;
      unit.train_time = design.m_seconds;
      unit.button = 1 + i;
      unit.icon = 0;
      unit.sounds = {};
      unit.enabled = true;

      const Rules::UnitText name{design.m_name, worldcraft::text(design.m_name)};
      auto help = worldcraft::text("air_help");
      const auto position = help.find("{seats}");
      if (position != std::string::npos) help.replace(position, 7, std::to_string(design.m_seats));
      config.RegisterGraphic({graphic, graphic, 1, directions, layer}, frameMs, stillSequence);
      if (!Rules::RegisterUnit(id, unit, name) || !config.RegisterUnit(id, unit, name, help))
      {
        error = "Air transport registration failed: " + std::to_string(id);
        return false;
      }

      Rules::TechRules tech;
      tech.valid = true;
      tech.required[0] = castleAge;
      tech.required_count = tech.required_listed = 1;
      tech.location = workshop;
      tech.time = researchSeconds;
      tech.cost_count = 2;
      tech.costs[0] = {Rules::Res::Wood, static_cast<int16_t>(design.m_researchWood), true};
      tech.costs[1] = {Rules::Res::Gold, static_cast<int16_t>(design.m_researchGold), true};
      tech.button = 1 + unitCount + i;
      tech.icon = 0;
      const auto& label = worldcraft::text(design.m_research);
      const Rules::TechText researchText{design.m_research, label,
        label + " (<cost>). " + worldcraft::text(std::string(design.m_research) + "_help")};
      if (!Rules::RegisterTech(firstResearch + i, tech, researchText, researchEffects(static_cast<Kind>(i))))
      {
        error = "Air transport research registration failed: " + std::to_string(firstResearch + i);
        return false;
      }
    }
    return true;
  }
}
