#pragma once

#include <string>
#include <cstdint>

namespace Core { enum class AirAction : uint8_t; }

namespace Core::air_transport
{
  inline constexpr int firstUnit = 1010;
  enum class Kind { Balloon, TwinBalloon, Dirigible, Carpet, Longboat, Platform, Count };
  inline constexpr int unitCount = static_cast<int>(Kind::Count);
  inline constexpr int firstResearch = 450;
  inline constexpr int workshop = 49;
  inline constexpr int firstGraphic = 59030;
  inline constexpr int flightLift = 48;
  inline constexpr const char* archivePath = "../mods/worldcraft/air-transport/air-transport.drs";

  inline constexpr bool isUnit(int id)
  {
    return id >= firstUnit && id < firstUnit + unitCount;
  }

  inline constexpr bool isResearch(int id)
  {
    return id >= firstResearch && id < firstResearch + unitCount;
  }

  inline constexpr int unitOf(Kind kind)
  {
    return firstUnit + static_cast<int>(kind);
  }

  inline constexpr int researchOf(Kind kind)
  {
    return firstResearch + static_cast<int>(kind);
  }

  inline constexpr int graphicOf(int id)
  {
    return firstGraphic + id - firstUnit;
  }

  bool load(std::string& error);
  const char* actionText(AirAction action, int resource = -1);
}
