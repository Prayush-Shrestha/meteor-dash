const vertexSource = `
  attribute vec2 corner;
  varying vec2 frameUv;
  void main() {
    gl_Position = vec4(corner, 0.0, 1.0);
    frameUv = vec2(corner.x * .5 + .5, .5 - corner.y * .5);
  }
`;

const fragmentSource = `
  precision highp float;
  varying vec2 frameUv;
  uniform sampler2D orbitPlate;
  uniform vec4 coverCrop;
  uniform float phase;

  // Center and radius of the Earth limb in the wide reference cover.
  const vec2 center = vec2(1.060, 1.145);
  const vec2 dimensions = vec2(1.0, .4);
  const float radius = .552;

  vec3 sampleSurface(vec2 p, float depth, float angle, vec3 still) {
    vec2 axis = vec2(.965, -.262);
    float side = dot(p, axis);
    float offset = side * (cos(angle) - 1.0) + depth * sin(angle);
    vec2 sampleUv = center + (p + axis * offset) * radius / dimensions;
    vec2 margin = min(sampleUv, 1.0 - sampleUv);
    float insideImage = smoothstep(0.0, .047, min(margin.x, margin.y));
    return mix(still, texture2D(orbitPlate, sampleUv).rgb, insideImage);
  }

  void main() {
    vec2 uv = coverCrop.xy + frameUv * coverCrop.zw;
    vec3 still = texture2D(orbitPlate, uv).rgb;
    vec2 p = (uv - center) * dimensions / radius;
    float radial = dot(p, p);
    float land = 1.0 - smoothstep(.84, .976, radial);
    if (land > 0.0) {
      float depth = sqrt(max(0.0, 1.0 - radial));
      vec3 rolling = sampleSurface(p, depth, phase * .24, still);
      if (phase > .77) {
        vec3 entering = sampleSurface(p, depth, (phase - 1.0) * .24, still);
        rolling = mix(rolling, entering, smoothstep(.77, 1.0, phase));
      }
      still = mix(still, rolling, land);
    }
    gl_FragColor = vec4(still, 1.0);
  }
`;

type OrbitRenderer = { paint: (seconds: number) => void; destroy: () => void };

export function createOrbitRenderer(canvas: HTMLCanvasElement, image: HTMLImageElement): OrbitRenderer | null {
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
  if (!gl) return null;

  const program = gl.createProgram();
  const vertices = gl.createBuffer();
  const texture = gl.createTexture();
  const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const destroy = () => {
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    gl.deleteBuffer(vertices);
    gl.deleteTexture(texture);
    gl.deleteProgram(program);
  };
  if (!program || !vertices || !texture || !vertex || !fragment) {
    destroy();
    return null;
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    destroy();
    return null;
  }

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "corner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  if (gl.getError() !== gl.NO_ERROR) {
    destroy();
    return null;
  }

  const cropUniform = gl.getUniformLocation(program, "coverCrop");
  const phaseUniform = gl.getUniformLocation(program, "phase");
  const resize = () => {
    const frame = canvas.getBoundingClientRect();
    if (!frame.width || !frame.height) return;
    const scale = Math.min(window.devicePixelRatio || 1, 1.5, 1440 / frame.width);
    canvas.width = Math.round(frame.width * scale);
    canvas.height = Math.round(frame.height * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
    const cover = Math.max(frame.width / image.naturalWidth, frame.height / image.naturalHeight);
    const cropX = frame.width / (cover * image.naturalWidth);
    const cropY = frame.height / (cover * image.naturalHeight);
    const style = getComputedStyle(canvas);
    const positionX = parseFloat(style.getPropertyValue("--orbit-position-x")) / 100;
    const positionY = parseFloat(style.getPropertyValue("--orbit-position-y")) / 100;
    gl.uniform4f(cropUniform, (1 - cropX) * positionX, (1 - cropY) * positionY, cropX, cropY);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  return {
    paint(seconds) {
      // Keep the photographed horizon and lighting fixed as the surface turns below it.
      gl.uniform1f(phaseUniform, (seconds / 33) % 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    destroy() {
      observer.disconnect();
      destroy();
    },
  };
}

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}
