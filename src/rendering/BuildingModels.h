#pragma once

#include <cstdint>
#include <string_view>
#include <vector>

namespace Rendering::building_models
{
  // Вершина в клетках относительно центра занимаемой площади.
  struct Point
  {
    float x, y, z;
    Point operator+(Point p) const { return {x + p.x, y + p.y, z + p.z}; }
    Point operator-(Point p) const { return {x - p.x, y - p.y, z - p.z}; }
    Point operator*(float f) const { return {x * f, y * f, z * f}; }
  };

  enum class Material : std::uint8_t
  {
    Stone, CutStone, Plaster, Timber, Boards, Iron, Slate, Clay, Straw, Team,
    Shade, Glass, Gold, Canvas, Earth, Field, Leaves, Water, Count
  };

  // Участок поверхности с локальными координатами текстуры.
  struct Vertex
  {
    Point m_point;
    float m_u, m_v;
  };

  // Грань с постоянной ориентацией относительно солнца.
  struct Triangle
  {
    Vertex m_corner[3];
    Material m_material;
    float m_light;
    std::uint32_t m_offset = 0;
    std::uint16_t m_width = 0;
    std::uint16_t m_height = 0;
    bool m_isSmoke = false;
  };

  // Ось мельницы проходит через ступицу вдоль диагонали (+x, +y).
  struct MillRotor
  {
    Point m_hub{};
    std::uint32_t m_firstFace = 0;
  };

  // Общая геометрия всех экземпляров одного вида здания.
  struct Model
  {
    std::vector<Triangle> m_faces;
    std::vector<Point> m_attachments;
    std::vector<std::uint32_t> m_texels;
    float m_top = 0;
    float m_radius = 0;
    MillRotor m_rotor;
  };

  // Записи с этим битом адресуются по SLP карты, остальные содержат тип постройки.
  constexpr std::uint32_t spriteTag = 1u << 30;
  bool loadCatalogModel(int id, int piece, std::uint32_t variant, Model& model);

  Model makeModel(std::string_view name, float width, float depth, int piece, bool isSite, bool isOpen);
}
