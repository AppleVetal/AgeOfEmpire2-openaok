#pragma once

#include <SDL2/SDL.h>
#include <array>
#include <cstring>

#ifdef _WIN32
#include <SDL2/SDL_opengl.h>
#endif

namespace Rendering::pov_output
{
  enum class Mode { Surface, Direct, Pbo };

  inline Mode requested()
  {
    const auto* mode = SDL_getenv("OPENAOK_POV_OUTPUT");
    if (!mode || !std::strcmp(mode, "gl")) return Mode::Direct;
    if (mode && !std::strcmp(mode, "pbo")) return Mode::Pbo;
    return Mode::Surface;
  }

#ifdef _WIN32
  // Хранит функции текущего контекста OpenGL, не требуя новой библиотеки при сборке.
  struct Api
  {
    template<class T>
    static bool load(T& entry, const char* name)
    {
      entry = reinterpret_cast<T>(SDL_GL_GetProcAddress(name));
      if (entry) return true;
      SDL_SetError("OpenGL entry point missing: %s", name);
      return false;
    }

    decltype(&glGetIntegerv) getInt{};
    decltype(&glGetError) error{};
    decltype(&glPixelStorei) store{};
    decltype(&glReadPixels) read{};
    decltype(&glFlush) flush{};
    PFNGLGENBUFFERSPROC genBuffers{};
    PFNGLDELETEBUFFERSPROC deleteBuffers{};
    PFNGLBINDBUFFERPROC bindBuffer{};
    PFNGLBUFFERDATAPROC bufferData{};
    PFNGLGETBUFFERSUBDATAPROC getBuffer{};
    PFNGLFENCESYNCPROC fence{};
    PFNGLDELETESYNCPROC deleteSync{};
    PFNGLCLIENTWAITSYNCPROC wait{};
    PFNGLGETFRAMEBUFFERATTACHMENTPARAMETERIVPROC attachment{};
    PFNGLBINDFRAMEBUFFERPROC bindFrame{};
    PFNGLCREATESHADERPROC createShader{};
    PFNGLSHADERSOURCEPROC source{};
    PFNGLCOMPILESHADERPROC compile{};
    PFNGLDELETESHADERPROC deleteShader{};
    PFNGLCREATEPROGRAMPROC createProgram{};
    PFNGLATTACHSHADERPROC attach{};
    PFNGLLINKPROGRAMPROC link{};
    PFNGLGETPROGRAMIVPROC status{};
    PFNGLGETPROGRAMINFOLOGPROC log{};
    PFNGLUSEPROGRAMPROC use{};
    PFNGLDELETEPROGRAMPROC deleteProgram{};
    PFNGLGETUNIFORMLOCATIONPROC location{};
    PFNGLUNIFORM4IPROC uniform{};
    PFNGLACTIVETEXTUREPROC activeTexture{};
    decltype(&glBindTexture) bindTexture{};
    decltype(&glPushAttrib) push{};
    decltype(&glPopAttrib) pop{};
    decltype(&glClear) clear{};
    decltype(&glClearColor) clearColor{};
    decltype(&glViewport) viewport{};
    decltype(&glDisable) disable{};
    decltype(&glPushClientAttrib) pushClient{};
    decltype(&glPopClientAttrib) popClient{};
    decltype(&glDisableClientState) disableClient{};
    decltype(&glDrawArrays) draw{};

    bool init(Mode mode)
    {
      if (!load(getInt, "glGetIntegerv") || !load(error, "glGetError") ||
          !load(read, "glReadPixels") || !load(store, "glPixelStorei")) return false;
      if (mode == Mode::Pbo)
        return load(genBuffers, "glGenBuffers") && load(deleteBuffers, "glDeleteBuffers") &&
               load(bindBuffer, "glBindBuffer") && load(bufferData, "glBufferData") &&
               load(getBuffer, "glGetBufferSubData") && load(fence, "glFenceSync") &&
               load(deleteSync, "glDeleteSync") && load(wait, "glClientWaitSync") && load(flush, "glFlush");
      return load(attachment, "glGetFramebufferAttachmentParameteriv") && load(bindFrame, "glBindFramebuffer") &&
             load(createShader, "glCreateShader") && load(source, "glShaderSource") &&
             load(compile, "glCompileShader") && load(deleteShader, "glDeleteShader") &&
             load(createProgram, "glCreateProgram") && load(attach, "glAttachShader") &&
             load(link, "glLinkProgram") && load(status, "glGetProgramiv") && load(log, "glGetProgramInfoLog") &&
             load(use, "glUseProgram") && load(deleteProgram, "glDeleteProgram") &&
             load(location, "glGetUniformLocation") && load(uniform, "glUniform4i") &&
             load(activeTexture, "glActiveTexture") && load(bindTexture, "glBindTexture") &&
             load(push, "glPushAttrib") && load(pop, "glPopAttrib") && load(clear, "glClear") &&
             load(clearColor, "glClearColor") && load(viewport, "glViewport") && load(disable, "glDisable") &&
             load(pushClient, "glPushClientAttrib") && load(popClient, "glPopClientAttrib") &&
             load(disableClient, "glDisableClientState") && load(draw, "glDrawArrays");
    }

    bool check(const char* operation) const
    {
      const auto code = error();
      if (!code) return true;
      SDL_SetError("%s: GL error 0x%x", operation, code);
      return false;
    }
  };

  // Владеет одной отложенной передачей и её точкой синхронизации.
  struct Slot
  {
    GLuint m_buffer = 0;
    GLsync m_sync = nullptr;
    int m_bytes = 0;
    int m_width = 0;
    int m_height = 0;
  };

  // Выводит кадры одного окна через общий контекст игры или очередь чтения PBO.
  class Output
  {
    Api m_gl;
    SDL_Window* m_main = nullptr;
    SDL_GLContext m_context = nullptr;
    GLuint m_program = 0;
    GLint m_mapping = -1;
    std::array<Slot, 2> m_slots{};
    std::size_t m_head = 0;
    std::size_t m_count = 0;

    bool activate() const
    {
      if (SDL_GL_GetCurrentContext() == m_context && SDL_GL_GetCurrentWindow() == m_main) return true;
      return SDL_GL_MakeCurrent(m_main, m_context) == 0;
    }

    bool createProgram()
    {
      // SDL_BlitScaled выбирает ближайший пиксель с фиксированным шагом 16.16.
      // Строка 0 текстуры SDL соответствует верхней строке окна.
      constexpr auto vertex = R"glsl(#version 130
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
})glsl";
      constexpr auto fragment = R"glsl(#version 130
uniform sampler2D image;
uniform ivec4 mapping;
out vec4 color;
void main() {
  ivec2 p = ivec2(int(gl_FragCoord.x) - mapping.x, mapping.y - int(gl_FragCoord.y));
  ivec2 uv = (p * mapping.zw + (mapping.zw >> 1)) >> 16;
  color = texelFetch(image, uv, 0);
})glsl";
      m_program = m_gl.createProgram();
      if (!m_program) return false;
      const auto add = [&](GLenum type, const char* text)
      {
        const auto shader = m_gl.createShader(type);
        if (!shader) return false;
        m_gl.source(shader, 1, &text, nullptr);
        m_gl.compile(shader);
        m_gl.attach(m_program, shader);
        m_gl.deleteShader(shader);
        return true;
      };
      if (!add(GL_VERTEX_SHADER, vertex) || !add(GL_FRAGMENT_SHADER, fragment)) return false;
      m_gl.link(m_program);
      GLint ok = 0;
      m_gl.status(m_program, GL_LINK_STATUS, &ok);
      if (!ok)
      {
        char info[512]{};
        m_gl.log(m_program, sizeof(info), nullptr, info);
        SDL_SetError("POV shader: %s", info);
        return false;
      }
      m_mapping = m_gl.location(m_program, "mapping");
      return m_mapping >= 0 && m_gl.check("POV shader");
    }

  public:
    Output() = default;
    Output(const Output&) = delete;
    Output& operator=(const Output&) = delete;

    ~Output()
    {
      if (!m_context || !activate()) return;
      if (m_program) m_gl.deleteProgram(m_program);
      for (const auto& slot : m_slots)
      {
        if (slot.m_sync) m_gl.deleteSync(slot.m_sync);
        if (slot.m_buffer) m_gl.deleteBuffers(1, &slot.m_buffer);
      }
    }

    bool init(SDL_Window* main, SDL_Window* window, Mode mode)
    {
      m_main = main;
      m_context = SDL_GL_GetCurrentContext();
      if (!m_context || SDL_GL_GetCurrentWindow() != main)
      {
        m_context = nullptr;
        SDL_SetError("No current game GL context");
        return false;
      }
      if (!m_gl.init(mode)) return false;
      if (mode == Mode::Pbo) return true;
      // Отключаем ожидание развёртки только для дополнительного окна.
      const int interval = SDL_GL_GetSwapInterval();
      if (!createProgram() || SDL_GL_MakeCurrent(window, m_context) != 0) return false;
      const bool ok = SDL_GL_SetSwapInterval(0) == 0;
      if (!activate()) return false;
      if (SDL_GL_GetSwapInterval() != interval && SDL_GL_SetSwapInterval(interval) != 0) return false;
      return ok;
    }

    bool isFull() const { return m_count == m_slots.size(); }
    bool hasPending() const { return m_count != 0; }

    bool enqueue(int w, int h)
    {
      if (isFull() || !activate()) return false;
      auto& slot = m_slots[(m_head + m_count) % m_slots.size()];
      if (!slot.m_buffer) m_gl.genBuffers(1, &slot.m_buffer);
      if (!slot.m_buffer) return false;
      GLint prev = 0, row = 0, alignment = 0;
      m_gl.getInt(GL_PIXEL_PACK_BUFFER_BINDING, &prev);
      m_gl.getInt(GL_PACK_ROW_LENGTH, &row);
      m_gl.getInt(GL_PACK_ALIGNMENT, &alignment);
      m_gl.bindBuffer(GL_PIXEL_PACK_BUFFER, slot.m_buffer);
      const int bytes = w * h * 4;
      if (slot.m_bytes != bytes) m_gl.bufferData(GL_PIXEL_PACK_BUFFER, bytes, nullptr, GL_STREAM_READ);
      m_gl.store(GL_PACK_ROW_LENGTH, 0);
      m_gl.store(GL_PACK_ALIGNMENT, 4);
      m_gl.read(0, 0, w, h, GL_BGRA, GL_UNSIGNED_INT_8_8_8_8_REV, nullptr);
      slot.m_sync = m_gl.fence(GL_SYNC_GPU_COMMANDS_COMPLETE, 0);
      m_gl.store(GL_PACK_ALIGNMENT, alignment);
      m_gl.store(GL_PACK_ROW_LENGTH, row);
      m_gl.bindBuffer(GL_PIXEL_PACK_BUFFER, prev);
      m_gl.flush();
      if (!slot.m_sync || !m_gl.check("PBO enqueue")) return false;
      slot.m_bytes = bytes;
      slot.m_width = w;
      slot.m_height = h;
      ++m_count;
      return true;
    }

    // Нулевая длительность проверки не блокирует другие окна.
    bool poll(SDL_Surface* pixels, bool& isReady)
    {
      isReady = false;
      if (!hasPending()) return true;
      if (!activate()) return false;
      auto& slot = m_slots[m_head];
      const auto state = m_gl.wait(slot.m_sync, 0, 0);
      if (state == GL_TIMEOUT_EXPIRED) return true;
      if (state == GL_WAIT_FAILED)
      {
        SDL_SetError("PBO wait failed");
        return false;
      }
      if (pixels && pixels->w == slot.m_width && pixels->h == slot.m_height && pixels->pitch == slot.m_width * 4)
      {
        GLint prev = 0;
        m_gl.getInt(GL_PIXEL_PACK_BUFFER_BINDING, &prev);
        m_gl.bindBuffer(GL_PIXEL_PACK_BUFFER, slot.m_buffer);
        m_gl.getBuffer(GL_PIXEL_PACK_BUFFER, 0, slot.m_bytes, pixels->pixels);
        m_gl.bindBuffer(GL_PIXEL_PACK_BUFFER, prev);
        isReady = true;
      }
      m_gl.deleteSync(slot.m_sync);
      slot.m_sync = nullptr;
      m_head = (m_head + 1) % m_slots.size();
      --m_count;
      return m_gl.check("PBO download");
    }

    int frontWidth() const { return m_slots[m_head].m_width; }

    bool show(SDL_Window* window, const SDL_Rect& dest, int w, int h, int height)
    {
      if (!activate() || !dest.w || !dest.h) return false;
      GLint frame = 0, texture = 0, program = 0;
      m_gl.getInt(GL_FRAMEBUFFER_BINDING, &frame);
      if (!frame) return false;
      m_gl.attachment(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_FRAMEBUFFER_ATTACHMENT_OBJECT_NAME, &texture);
      m_gl.getInt(GL_CURRENT_PROGRAM, &program);
      if (!texture || !m_gl.check("POV target") || SDL_GL_MakeCurrent(window, m_context) != 0) return false;

      // Сохраняем также клиентские массивы SDL, указывающие на временные данные команд.
      m_gl.bindFrame(GL_FRAMEBUFFER, 0);
      m_gl.push(GL_ALL_ATTRIB_BITS);
      m_gl.pushClient(GL_CLIENT_VERTEX_ARRAY_BIT);
      m_gl.disableClient(GL_VERTEX_ARRAY);
      m_gl.disableClient(GL_TEXTURE_COORD_ARRAY);
      m_gl.disableClient(GL_COLOR_ARRAY);
      m_gl.disable(GL_BLEND);
      m_gl.disable(GL_SCISSOR_TEST);
      m_gl.disable(GL_DEPTH_TEST);
      m_gl.disable(GL_CULL_FACE);
      m_gl.disable(GL_DITHER);
      m_gl.viewport(dest.x, height - dest.y - dest.h, dest.w, dest.h);
      m_gl.clearColor(0, 0, 0, 1);
      m_gl.clear(GL_COLOR_BUFFER_BIT);
      m_gl.activeTexture(GL_TEXTURE0);
      m_gl.bindTexture(GL_TEXTURE_2D, texture);
      m_gl.use(m_program);
      m_gl.uniform(m_mapping, dest.x, height - dest.y - 1, (w << 16) / dest.w, (h << 16) / dest.h);
      m_gl.draw(GL_TRIANGLES, 0, 3);
      m_gl.use(program);
      m_gl.popClient();
      m_gl.pop();
      const bool ok = m_gl.check("POV draw");
      if (ok) SDL_GL_SwapWindow(window);
      if (!activate()) return false;
      m_gl.bindFrame(GL_FRAMEBUFFER, frame);
      return ok && m_gl.check("POV restore");
    }
  };
#endif
}
