#include "BuildingModels.h"

#include <algorithm>
#include <cmath>
#include <utility>

namespace Rendering::building_models
{
  namespace
  {
    using M = Material;
    constexpr float pi = 3.141592654f;

    float length(Point p)
    {
      return std::sqrt(p.x * p.x + p.y * p.y + p.z * p.z);
    }

    // Собирает постройку из стен, кровли, проёмов и мелких деталей в координатах карты.
    struct Builder
    {
      Model m_model;
      float m_angle = 0;

      void triangle(Vertex a, Vertex b, Vertex c, M surface)
      {
        const auto u = b.m_point - a.m_point, v = c.m_point - a.m_point;
        const Point n{u.y * v.z - u.z * v.y, u.z * v.x - u.x * v.z, u.x * v.y - u.y * v.x};
        const float norm = length(n);
        if (norm < 0.000001f) return;
        const float sun = (n.x * 0.56f - n.y * 0.38f + n.z * 0.74f) / norm;
        const float light = 0.70f + 0.16f * n.z / norm + 0.52f * std::max(0.0f, sun);
        m_model.m_faces.push_back({{a, b, c}, surface, light});
      }

      void face(Point a, Point b, Point c, Point d, M surface)
      {
        const float w = length(b - a);
        const float h = length(d - a);
        const float inset = (w - length(c - d)) * 0.5f;
        const Vertex v0{a, 0, 0}, v1{b, w, 0}, v2{c, w - inset, h}, v3{d, inset, h};
        triangle(v0, v1, v2, surface);
        triangle(v0, v2, v3, surface);
      }

      void box(float x, float y, float z, float w, float d, float h, M m)
      {
        const Point a{x - w / 2, y - d / 2, z}, b{a.x + w, a.y, z};
        const Point c{b.x, a.y + d, z}, e{a.x, c.y, z}, up{0, 0, h};
        face(a, b, b + up, a + up, m);
        face(b, c, c + up, b + up, m);
        face(c, e, e + up, c + up, m);
        face(e, a, a + up, e + up, m);
        face(a + up, b + up, c + up, e + up, m);
      }

      void ring(float x, float y, float z, float r, float end, float h, M m, int sides = 16)
      {
        const Point base{x, y, z}, top{x, y, z + h};
        auto direction = [sides](int i)
        {
          const float t = (i + 0.5f) * 2 * pi / sides;
          return Point{std::cos(t), std::sin(t), 0};
        };
        for (int i = 0; i < sides; ++i)
        {
          const auto a = direction(i), b = direction(i + 1);
          face(base + a * r, base + b * r, top + b * end, top + a * end, m);
          if (end > 0) face(top + a * end, top + b * end, top, top, m);
        }
      }

      void roof(float x, float y, float z, float w, float d, float h, M surface, float ridge = 0.78f)
      {
        const Point a{x - w / 2, y - d / 2, z}, b{x + w / 2, a.y, z};
        const Point c{b.x, y + d / 2, z}, e{a.x, c.y, z};
        const Point l{x - ridge * w / 2, y, z + h}, r{x + ridge * w / 2, y, z + h};
        box(x, y, z - 0.055f, w, d, 0.058f, M::Timber);
        face(a, b, r, l, surface);
        face(b, c, r, r, surface);
        face(c, e, l, r, surface);
        face(e, a, l, l, surface);
        if (ridge > 0.05f) box(x, y, z + h - 0.014f, ridge * w + 0.045f, 0.065f, 0.052f, M::Timber);
        else ring(x, y, z + h - 0.04f, 0.065f, 0, 0.16f, M::Gold, 8);
        m_model.m_attachments.push_back({x, y, z + h});
      }

      void flag(float x, float y, float z, float scale = 1.0f)
      {
        const float h = 0.76f * scale;
        box(x, y, z, 0.027f, 0.027f, h, M::Timber);
        ring(x, y, z + h, 0.043f, 0, 0.09f, M::Gold, 6);
        const Point a{x, y, z + h - 0.26f * scale};
        const Point b = a + Point{-0.23f, 0.065f, 0.028f} * scale;
        const Point c = b + Point{-0.24f, -0.04f, -0.054f} * scale;
        const Point up{0, 0, 0.24f * scale};
        face(a, b, b + up, a + up, M::Team);
        face(b, c, c + up, b + up, M::Team);
        face(a, b, b + up * 0.14f, a + up * 0.14f, M::Gold);
      }

      void arch(float x, float y, float z, float w, float h, M m)
      {
        const float r = w / 2;
        const Point centre{x, y, z + h - r};
        box(x, y, z, w, 0.036f, h - r, m);
        for (int i = 0; i < 10; ++i)
        {
          auto arc = [&](int k, float radius)
          {
            const float t = pi * k / 10;
            return centre + Point{std::cos(t) * radius, 0, std::sin(t) * radius};
          };
          face(centre, arc(i + 1, r), arc(i, r), centre, m);
          face(arc(i, r), arc(i + 1, r), arc(i + 1, r * 1.22f), arc(i, r * 1.22f), M::CutStone);
        }
        for (float sign : {-1.0f, 1.0f})
          box(x + sign * r * 1.11f, y, z, r * 0.22f, 0.075f, h - r, M::CutStone);
      }

      void windows(float x, float y, float z, float w, float d, int n, bool isFort)
      {
        const float size = isFort ? 0.065f : 0.145f;
        for (float s : {-1.0f, 1.0f})
        {
          for (int i = 0; i < n; ++i)
          {
            const float off = (i + 0.5f) / n - 0.5f;
            box(x + off * w, y + s * d * 0.5f, z, size, 0.034f, 0.245f, M::Shade);
            box(x + s * w * 0.5f, y + off * d, z, 0.034f, size, 0.245f, M::Shade);
            if (!isFort)
            {
              box(x + off * w, y + s * d * 0.5f, z - 0.026f, size + 0.074f, 0.072f, 0.036f, M::Timber);
              box(x + s * w * 0.5f, y + off * d, z - 0.026f, 0.072f, size + 0.074f, 0.036f, M::Timber);
              box(x + off * w, y + s * (d * 0.5f + 0.019f), z + 0.04f, 0.035f, 0.015f, 0.17f, M::Glass);
            }
          }
        }
      }

      void battlements(float x, float y, float z, float w, float d, int count)
      {
        box(x, y, z, w, d, 0.074f, M::CutStone);
        for (int i = 0; i < count; ++i)
        {
          const float f = static_cast<float>(i) / (count - 1) - 0.5f;
          for (float sign : {-1.0f, 1.0f})
          {
            box(x + (w - 0.14f) * f, y + sign * (d - 0.13f) / 2, z + 0.07f,
                w * 0.62f / count, 0.14f, 0.17f, M::Stone);
            if (i && i + 1 < count)
              box(x + sign * (w - 0.13f) / 2, y + (d - 0.14f) * f, z + 0.07f,
                  0.14f, d * 0.62f / count, 0.17f, M::Stone);
          }
        }
      }

      void turret(float x, float y, float r, float h)
      {
        ring(x, y, 0, r * 1.13f, r, 0.26f, M::CutStone);
        ring(x, y, 0.24f, r, r, h - 0.46f, M::Stone);
        ring(x, y, h - 0.25f, r, r * 1.14f, 0.105f, M::CutStone);
        ring(x, y, h - 0.145f, r * 1.14f, r * 1.14f, 0.096f, M::Team);
        ring(x, y, h - 0.05f, r * 1.15f, r * 1.15f, 0.065f, M::CutStone);
        ring(x, y, h + 0.015f, r * 0.89f, r * 0.89f, 0.01f, M::Boards);
        box(x, y, h + 0.024f, 0.25f, 0.31f, 0.016f, M::Timber);
        for (float offset : {-0.09f, 0.09f}) box(x, y + offset, h + 0.04f, 0.27f, 0.042f, 0.018f, M::Iron);
        for (int i = 0; i < 8; ++i)
        {
          const float t = 2 * pi * i / 8;
          const float a = std::cos(t), b = std::sin(t);
          box(x + r * a, y + r * b, h, 0.15f, 0.15f, 0.17f, M::Stone);
          box(x + r * a, y + r * b, h - 0.71f, 0.051f, 0.051f, 0.26f, M::Shade);
        }
        m_model.m_attachments.push_back({x, y, h});
      }

      void castle()
      {
        box(0, 0, 0, 3.78f, 3.78f, 0.11f, M::CutStone);
        for (float s : {-1.0f, 1.0f})
        {
          box(0, s * 1.47f, 0, 2.94f, 0.33f, 1.32f, M::Stone);
          box(s * 1.47f, 0, 0, 0.33f, 2.94f, 1.32f, M::Stone);
          for (int i = -4; i <= 4; ++i)
          {
            box(i * 0.3f, s * 1.56f, 1.31f, 0.16f, 0.16f, 0.21f, M::CutStone);
            box(s * 1.56f, i * 0.3f, 1.31f, 0.16f, 0.16f, 0.21f, M::CutStone);
          }
          for (float t : {-1.0f, 1.0f}) turret(s * 1.44f, t * 1.44f, 0.43f, t < 0 ? 2.36f : 2.04f);
        }
        box(-0.15f, -0.31f, 0, 1.75f, 1.62f, 2.65f, M::Stone);
        box(-0.15f, -0.31f, 2.44f, 1.84f, 1.71f, 0.115f, M::Team);
        windows(-0.15f, -0.31f, 1.95f, 1.75f, 1.62f, 4, true);
        battlements(-0.15f, -0.31f, 2.59f, 1.92f, 1.81f, 6);
        box(0, 1.48f, 0, 1.20f, 0.78f, 1.66f, M::Stone);
        battlements(0, 1.48f, 1.66f, 1.29f, 0.89f, 4);
        arch(0, 1.9f, 0.05f, 0.75f, 1.19f, M::Boards);
        for (float s : {-1.0f, 1.0f})
        {
          box(s * 0.5f, 1.89f, 0.87f, 0.14f, 0.034f, 0.71f, M::Team);
          box(s * 0.5f, 1.91f, 0.92f, 0.14f, 0.032f, 0.055f, M::Gold);
        }
        box(0, 1.93f, 0.48f, 0.027f, 0.028f, 0.82f, M::Timber);
        for (float z : {0.27f, 0.71f}) box(0, 1.94f, z, 0.71f, 0.044f, 0.044f, M::Iron);
        for (float s : {-1.0f, 1.0f})
        {
          box(s * 1.64f, 0, 0.61f, 0.038f, 0.32f, 0.61f, M::Team);
          box(s * 1.66f, 0, 0.73f, 0.021f, 0.32f, 0.046f, M::Gold);
          box(s * 1.66f, 0, 1.19f, 0.044f, 0.46f, 0.051f, M::Timber);
          box(s * 0.69f, -1.64f, 0, 0.19f, 0.19f, 1.26f, M::CutStone);
        }
        box(-0.62f, -0.74f, 2.666f, 0.42f, 0.41f, 0.046f, M::Boards);
        box(-0.15f, -0.31f, 2.66f, 0.18f, 0.18f, 0.12f, M::Iron);
        flag(-0.15f, -0.31f, 2.68f, 1.16f);
        m_model.m_attachments.push_back({0, 0, 2.68f});
      }

      void watch(bool isStone)
      {
        box(0, 0, 0, 0.91f, 0.91f, 0.19f, M::CutStone);
        box(0, 0, 0.18f, 0.73f, 0.73f, 1.46f, M::Stone);
        arch(0, 0.39f, 0.01f, 0.32f, 0.63f, M::Boards);
        windows(0, 0, 1.01f, 0.73f, 0.73f, 1, true);
        for (float a : {-0.38f, 0.38f})
          for (float b : {-0.38f, 0.38f}) box(a, b, 0, 0.068f, 0.068f, 1.69f, M::Timber);
        box(0, 0, 1.53f, 1.00f, 1.00f, 0.12f, M::Timber);
        box(0, 0, 1.65f, 0.94f, 0.94f, 0.54f, isStone ? M::Stone : M::Plaster);
        windows(0, 0, 1.81f, 0.94f, 0.94f, 2, false);
        for (float a : {-0.47f, 0.47f})
          for (float b : {-0.47f, 0.47f}) box(a, b, 1.64f, 0.065f, 0.065f, 0.59f, M::Timber);
        box(0, 0, 2.14f, 1.03f, 1.03f, 0.09f, M::Team);
        if (isStone) battlements(0, 0, 2.23f, 1.13f, 1.13f, 4);
        else roof(0, 0, 2.27f, 1.24f, 1.24f, 0.60f, M::Slate, 0);
        flag(-0.35f, -0.35f, 2.23f, 0.87f);
      }

      void hall(float x, float y, float z, float w, float d, float h, M tile, bool hasDoor = true)
      {
        box(x, y, z, w + 0.08f, d + 0.08f, 0.18f, M::Stone);
        box(x, y, z + 0.16f, w, d, h - 0.16f, M::Plaster);
        box(x, y, z + h - 0.08f, w + 0.04f, d + 0.04f, 0.085f, M::Team);
        for (float a : {-0.5f, 0.5f})
        {
          for (float b : {-0.5f, 0.5f})
            box(x + a * w, y + b * d, z, 0.078f, 0.078f, h, M::Timber);
          box(x + a * w, y, z + 0.2f, 0.064f, d, 0.064f, M::Timber);
          box(x, y + a * d, z + 0.2f, w, 0.064f, 0.064f, M::Timber);
        }
        windows(x, y, z + h - 0.44f, w, d, w > 2.1f ? 4 : 2, false);
        if (hasDoor) arch(x, y + d / 2 + 0.025f, z, 0.36f, std::min(0.69f, h), M::Boards);
        roof(x, y, z + h + 0.04f, w + 0.22f, d + 0.22f, d * 0.39f, tile);
      }

      void stall(float x, float y, float base, float w, float d, float h, M m)
      {
        for (float a : {-0.5f, 0.5f})
          for (float b : {-0.5f, 0.5f})
          {
            box(x + a * w, y + b * d, base, 0.075f, 0.075f, h, M::Timber);
            box(x + a * w, y + b * d, base, 0.132f, 0.132f, 0.12f, M::Stone);
          }
        box(x, y, base + h - 0.095f, w + 0.09f, d + 0.09f, 0.058f, M::Team);
        roof(x, y, base + h, w + 0.24f, d + 0.22f, 0.36f * d, m, 0.91f);
      }

      void town()
      {
        box(0, 0, 0, 3.9f, 3.7f, 0.025f, M::Earth);
        stall(0, -0.44f, 0, 1.46f, 1.28f, 1.81f, M::Straw);
        box(0, -0.44f, 0.83f, 1.67f, 1.50f, 0.14f, M::Boards);
        box(0, -0.54f, 0.95f, 1.29f, 0.94f, 0.66f, M::Boards);
        for (float s : {-1.0f, 1.0f})
        {
          stall(s * 1.36f, 0.49f, 0, 0.98f, 1.80f, 0.88f, M::Straw);
          box(s * 1.36f, 0.48f, 0, 0.66f, 0.36f, 0.24f, M::Boards);
          box(s * 0.79f, -0.44f, 1.23f, 0.06f, 1.47f, 0.06f, M::Timber);
          for (int i = -3; i <= 3; ++i)
            box(s * 0.79f, -0.44f + i * 0.218f, 0.96f, 0.038f, 0.046f, 0.31f, M::Timber);
          box(s * 0.67f, 0.23f, 0.85f, 0.135f, 0.04f, 0.64f, M::Team);
        }
        for (int i = 0; i < 8; ++i) box(0, 1.36f - 0.147f * i, 0.01f, 0.64f, 0.153f, 0.115f * (i + 1), M::Boards);
        flag(0.38f, -0.44f, 2.25f);
      }

      void church(float size, bool isMosque)
      {
        box(0, 0, 0, 1.68f, 2.43f, 1.24f, M::CutStone);
        box(0, -0.28f, 0, 2.64f, 1.12f, 1.15f, M::Stone);
        roof(0, -0.28f, 1.19f, 2.83f, 1.32f, 0.49f, M::Clay);
        roof(0, 0, 1.28f, 1.82f, 2.67f, 0.52f, M::Clay, 0.23f);
        for (float s : {-1.0f, 1.0f})
        {
          arch(s * 0.53f, 1.24f, 0.46f, 0.19f, 0.52f, M::Glass);
          box(s * 0.86f, 0.96f, 0, 0.18f, 0.25f, 1.27f, M::CutStone);
        }
        arch(0, 1.24f, 0, 0.51f, 0.89f, M::Boards);
        ring(0, -0.24f, 1.29f, 0.57f, 0.57f, 1.12f, M::CutStone, 8);
        ring(0, -0.24f, 2.27f, 0.61f, 0.61f, 0.09f, M::Team, 8);
        ring(0, -0.24f, 2.41f, 0.70f, isMosque ? 0.63f : 0.24f, 0.36f, isMosque ? M::Gold : M::Clay);
        ring(0, -0.24f, 2.77f, isMosque ? 0.63f : 0.24f, 0, 0.29f, isMosque ? M::Gold : M::Clay);
        for (int i = 0; i < 8; ++i)
          box(0.53f * std::cos(i * pi / 4), -0.24f + 0.53f * std::sin(i * pi / 4), 1.81f,
              0.105f, 0.105f, 0.35f, M::Shade);
        box(0, -0.24f, 3, 0.045f, 0.045f, 0.38f, M::Gold);
        if (!isMosque) box(0, -0.24f, 3.22f, 0.26f, 0.045f, 0.048f, M::Gold);
        if (size > 3)
        {
          box(0, 0, 0, size * 0.91f, size * 0.91f, 0.14f, M::CutStone);
          for (float x : {-1.0f, 1.0f})
            for (float y : {-1.0f, 1.0f})
            {
              const float p = x * size * 0.38f, q = y * size * 0.38f;
              ring(p, q, 0, 0.35f, 0.26f, 2.5f, M::CutStone, 8);
              ring(p, q, 2.5f, 0.36f, 0, 0.86f, M::Slate, 8);
            }
        }
      }

      void dock(float w)
      {
        box(0, 0, 0.11f, w * 0.97f, w * 0.92f, 0.14f, M::Boards);
        for (int x = -1; x <= 1; ++x)
          for (int y = -1; y <= 1; ++y)
            ring(x * w * 0.45f, y * w * 0.43f, -0.1f, 0.086f, 0.078f, 0.58f, M::Timber, 7);
        hall(-0.19f, -0.37f, 0.25f, 1.69f, 1.27f, 0.9f, M::Clay);
        for (int i = 0; i < 4; ++i) ring(-0.91f + i * 0.32f, 0.84f, 0.25f, 0.134f, 0.129f, 0.36f, M::Boards, 9);
        box(0.99f, 0.53f, 0.25f, 0.096f, 0.096f, 1.66f, M::Timber);
        box(0.99f, 0.82f, 1.76f, 0.062f, 1.24f, 0.073f, M::Timber);
        box(0.99f, 1.4f, 1.07f, 0.022f, 0.022f, 0.70f, M::Timber);
        box(0.99f, 1.4f, 0.77f, 0.30f, 0.27f, 0.32f, M::Boards);
        flag(0.99f, 0.53f, 1.87f, 0.8f);
      }

      void wall(bool isWood, int piece)
      {
        if (piece == 0) m_angle = pi / 2;
        if (piece == 3) m_angle = -pi / 4;
        if (piece == 4) m_angle = pi / 4;
        const float width = piece == 2 ? 0.59f : piece > 2 ? 1.43f : 1.01f;
        if (isWood)
        {
          for (int i = -3; i <= 3; ++i)
          {
            const float x = i * width / 7;
            ring(x, 0, 0, 0.086f, 0.077f, 0.81f, M::Boards, 6);
            ring(x, 0, 0.81f, 0.077f, 0, 0.14f, M::Timber, 6);
          }
          box(0, 0, 0.56f, width, 0.18f, 0.063f, M::Timber);
          return;
        }
        box(0, 0, 0, width, 0.41f, 1.02f, M::Stone);
        battlements(0, 0, 1, width, 0.45f, 3);
      }

      void gate(char orientation, bool isOpen)
      {
        if (orientation == 'A') m_angle = pi / 2;
        if (orientation == 'C') m_angle = -pi / 4;
        if (orientation == 'D') m_angle = pi / 4;
        for (float s : {-1.0f, 1.0f})
        {
          box(s * 1.44f, 0, 0, 1, 0.94f, 1.71f, M::Stone);
          box(s * 1.44f, 0, 1.48f, 1.04f, 0.96f, 0.11f, M::Team);
          battlements(s * 1.44f, 0, 1.72f, 1.08f, 1, 4);
        }
        box(0, 0, 1.12f, 2, 0.65f, 0.43f, M::Stone);
        for (int i = -5; i <= 5; ++i)
          box(i * 0.18f, 0, isOpen ? 1.02f : 0, 0.066f, 0.15f, isOpen ? 0.16f : 1.14f, M::Iron);
        flag(-1.44f, 0, 1.78f);
      }

      void village(std::string_view name, float w, float d)
      {
        const auto kind = name.substr(0, 4);
        const bool isLarge = w >= 3;
        const bool isMilitary = kind == "BRKS" || kind == "ARRG";
        const bool isForge = kind == "BLAC" || kind == "SIWS";
        const bool isTrade = kind == "MRKT" || kind == "TDWS";
        const bool isMill = kind == "MILL";
        const bool isMine = kind == "MINE" || kind == "SMIL";
        const bool isSchool = kind == "UNIV";
        const bool isStable = kind == "STBL";
        const bool isEarly = name == kind || name.back() == '2';
        const M tile = isForge ? M::Slate : isEarly && !isSchool ? M::Straw : M::Clay;
        const float h = isSchool ? 1.67f : isMill ? 1.39f : isLarge ? 1.04f : 0.88f;
        const float rear = isLarge ? -d * 0.2f : -0.12f;
        box(0, 0, 0, w * 0.91f, d * 0.89f, 0.025f, M::Earth);
        hall(0, rear, 0.02f, w * (isTrade ? 0.56f : 0.78f), d * (isLarge ? 0.43f : 0.61f), h, tile);
        if (isMilitary || isSchool)
        {
          const float x = -w * 0.32f;
          box(x, 0.32f, 0, 0.81f, d * 0.52f, 1.14f, M::Stone);
          roof(x, 0.32f, 1.18f, 0.96f, d * 0.54f, 0.52f, M::Slate, 0.16f);
          flag(x, 0.32f, 1.67f);
          for (int i = 0; i < 3; ++i)
          {
            box(0.22f + i * 0.31f, 0.98f, 0, 0.045f, 0.045f, 0.8f, M::Timber);
            if (kind == "ARRG") box(0.22f + i * 0.31f, 0.98f, 0.43f, 0.28f, 0.09f, 0.28f, M::Canvas);
          }
          if (isSchool) windows(0, rear, 0.46f, w * 0.78f, d * 0.43f, 4, false);
        }
        else if (isForge)
        {
          box(-0.59f, rear, 0, 0.31f, 0.35f, 2.18f, M::Stone);
          box(-0.59f, rear, 2.11f, 0.37f, 0.41f, 0.12f, M::Iron);
          stall(0.7f, 0.75f, 0, 0.77f, 0.86f, 0.89f, M::Clay);
          box(0.7f, 0.75f, 0, 0.52f, 0.41f, 0.35f, M::Iron);
          if (kind == "SIWS") box(-0.63f, 0.82f, 0, 0.76f, 1.05f, 0.54f, M::Boards);
        }
        else if (isTrade)
        {
          for (int i = -1; i <= 1; ++i)
          {
            stall(i * 1.26f, 0.94f, 0, 0.91f, 1.12f, 0.89f, i ? M::Canvas : M::Team);
            box(i * 1.26f, 1.24f, 0, 0.91f, 0.35f, 0.37f, M::Boards);
            box(i * 1.26f, 1.24f, 0.37f, 0.82f, 0.29f, 0.08f, i ? M::Leaves : M::Gold);
          }
        }
        else if (isMill)
        {
          for (int i = 0; i < 4; ++i)
          {
            const float t = 0.37f + i * pi / 2;
            const Point arm{std::cos(t), 0, std::sin(t)}, side{-arm.z, 0, arm.x}, hub{0, 0.75f, 1.28f};
            const Point root = hub + arm * 0.17f, tip = hub + arm * 1.09f;
            face(root, tip, tip + side * 0.22f, root + side * 0.13f, M::Canvas);
            face(hub, tip, tip - side * 0.042f, hub - side * 0.042f, M::Timber);
          }
          box(0, 0.62f, 1.21f, 0.15f, 0.46f, 0.15f, M::Timber);
        }
        else if (isStable)
        {
          for (int i = -2; i <= 2; ++i) box(i * 0.64f, 1.26f, 0, 0.08f, 0.08f, 0.62f, M::Timber);
          for (float z : {0.22f, 0.44f}) box(0, 1.26f, z, 2.6f, 0.066f, 0.071f, M::Boards);
          stall(-0.92f, 0.5f, 0, 0.62f, 0.87f, 0.84f, M::Straw);
        }
        else if (isMine)
        {
          for (int i = 0; i < 4; ++i)
            box(-0.62f + i * 0.33f, 0.73f, 0.02f, 0.31f, 0.31f, 0.32f - i * 0.052f,
                kind == "MINE" ? M::Stone : M::Boards);
        }
        else
        {
          box(0.42f, -0.22f, h, 0.16f, 0.21f, 0.76f, M::Stone);
          ring(-0.69f, 0.61f, 0.02f, 0.18f, 0.12f, 0.32f, M::Leaves, 8);
        }
      }

      Model finish()
      {
        const float c = std::cos(m_angle), s = std::sin(m_angle);
        auto rotate = [=](Point p) { return Point{p.x * c - p.y * s, p.y * c + p.x * s, p.z}; };
        for (auto& tri : m_model.m_faces)
          for (auto& v : tri.m_corner)
          {
            auto& p = v.m_point;
            p = rotate(p);
            m_model.m_top = std::max(m_model.m_top, p.z);
            m_model.m_radius = std::max(m_model.m_radius, std::hypot(p.x, p.y));
          }
        for (auto& p : m_model.m_attachments) p = rotate(p);
        if (m_model.m_attachments.empty()) m_model.m_attachments.push_back({0, 0, m_model.m_top});
        return std::move(m_model);
      }
    };
  }

  Model makeModel(std::string_view name, float width, float depth, int piece, bool isSite, bool isOpen)
  {
    Builder b;
    const auto kind = name.substr(0, 4);
    if (isSite)
    {
      b.box(0, 0, 0, width, depth, 0.09f, M::Stone);
      for (float s : {-0.45f, 0.45f})
      {
        for (float t : {-0.45f, 0.45f}) b.box(s * width, t * depth, 0, 0.08f, 0.08f, 1, M::Timber);
        b.box(0, s * depth, 0.72f, width, 0.27f, 0.065f, M::Boards);
        b.box(s * width, 0, 0.85f, 0.07f, depth, 0.076f, M::Timber);
      }
    }
    else if (kind == "CSTL") b.castle();
    else if (kind == "RTWC") b.town();
    else if (kind == "WCTW" || kind == "HTAT" || kind == "HTOF") b.watch(name == "WCTW3" || name == "WCTW4");
    else if (kind == "DOCK" || kind == "PORT") b.dock(width);
    else if (kind == "WALL" || kind == "TWAL") b.wall(name == "WALL", piece);
    else if (name.size() >= 3 && name.substr(0, 2) == "GT")
      b.gate(name[2], isOpen || (name.size() >= 4 && name[3] == 'B'));
    else if (kind == "CRCH" || kind == "MSQU" || kind == "CATH" || kind == "WNDR")
      b.church(width, kind == "MSQU");
    else if (kind == "FARM" || kind == "FTRA")
    {
      const bool farm = kind == "FARM";
      b.box(0, 0, 0, width, depth, 0.025f, farm ? M::Earth : M::Water);
      for (int i = -4; i <= 4; ++i)
        b.box(width * i * 0.104f, 0, 0.025f, width * 0.071f, depth * 0.92f, 0.055f, farm ? M::Field : M::Boards);
    }
    else if (kind == "TERR")
    {
      for (float s : {-1.0f, 1.0f}) b.box(s * 0.42f, 0, 0, 0.12f, 0.92f, 0.12f, M::Stone);
      b.box(0, -0.44f, 0, 0.91f, 0.12f, 0.22f, M::Stone);
      b.box(-0.32f, -0.28f, 0, 0.21f, 0.21f, 0.5f, M::CutStone);
    }
    else if (name.size() >= 3 && name.substr(0, 2) == "BG")
    {
      if (name[2] == 'A') b.m_angle = pi / 2;
      b.box(0, 0, 0, 3, 2, 0.16f, M::CutStone);
      for (float s : {-0.92f, 0.92f}) b.box(0, s, 0.15f, 3, 0.14f, 0.23f, M::Stone);
    }
    else if (kind == "YERT" || name.substr(0, 3) == "PAV")
    {
      const float r = width * 0.43f;
      b.ring(0, 0, 0, r, r, r * 0.81f, M::Canvas);
      b.ring(0, 0, r * 0.72f, r * 1.02f, r * 1.02f, 0.075f, M::Team);
      b.ring(0, 0, r * 0.81f, r * 1.06f, r * 0.21f, r * 0.65f, M::Straw);
      b.arch(0, r, 0, r * 0.46f, r * 0.67f, M::Shade);
    }
    else if (kind == "HPYR" || kind == "HGPR" || kind == "HDOR" || kind == "SPEC")
    {
      for (int i = 0; i < 12; ++i)
        b.box(0, 0, i * 0.2f, width * (1 - i * 0.068f), depth * (1 - i * 0.068f), 0.2f, M::CutStone);
      b.box(0, 0, 2.4f, 0.82f, 0.82f, 0.64f, M::Gold);
    }
    else b.village(name, width, depth);
    return b.finish();
  }
}
