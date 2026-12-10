// The noise the clouds are carved from: a 3D texture made on the GPU when the world starts, and it tiles in every
// direction, so the cloud field can repeat without seams.
//   red: the big shapes, smooth Perlin noise mixed with bubbly Worley noise (the "Perlin-Worley" used for clouds)
//   green: mid-size Worley detail, for eating into the shapes' edges
//   blue: fine Worley detail

import { LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, RepeatWrapping, Scene, ShaderMaterial, WebGL3DRenderTarget, type Data3DTexture, type WebGLRenderer } from 'three'

const SIZE = 128

const fragmentShader = /* glsl */ `
  uniform float uZ;
  varying vec2 vUv;

  // a random vector for a lattice point; the point is wrapped by the period, so the noise tiles
  vec3 hash33(vec3 p) {
    p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
    return fract(sin(p) * 43758.5453123);
  }
  float perlin(vec3 x, float period) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float c[8];
    for (int k = 0; k < 8; k++) {
      vec3 o = vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1));
      vec3 g = hash33(mod(i + o, period)) * 2.0 - 1.0;
      c[k] = dot(g, f - o);
    }
    return mix(mix(mix(c[0], c[1], u.x), mix(c[2], c[3], u.x), u.y), mix(mix(c[4], c[5], u.x), mix(c[6], c[7], u.x), u.y), u.z);
  }
  // 1 at the cells' feature points, falling to 0 between them
  float worley(vec3 x, float period) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    float nearest = 1.0;
    for (int z = -1; z <= 1; z++)
      for (int y = -1; y <= 1; y++)
        for (int w = -1; w <= 1; w++) {
          vec3 o = vec3(float(w), float(y), float(z));
          vec3 r = o + hash33(mod(i + o, period)) - f;
          nearest = min(nearest, dot(r, r));
        }
    return 1.0 - sqrt(nearest);
  }
  float worleyFbm(vec3 p, float period) {
    return worley(p * period, period) * 0.625 + worley(p * period * 2.0, period * 2.0) * 0.25 + worley(p * period * 4.0, period * 4.0) * 0.125;
  }

  void main() {
    vec3 p = vec3(vUv, uZ);
    float smooth_ = perlin(p * 4.0, 4.0) * 0.5 + perlin(p * 8.0, 8.0) * 0.25 + perlin(p * 16.0, 16.0) * 0.125;
    smooth_ = smooth_ / 0.875 * 0.5 + 0.5;
    float bubbly = worleyFbm(p, 4.0);
    float shape = clamp((smooth_ - (bubbly - 1.0)) / (2.0 - bubbly) , 0.0, 1.0);
    gl_FragColor = vec4(shape, worleyFbm(p, 8.0), worleyFbm(p, 16.0), 1.0);
  }
`

// Makes the texture; the caller disposes the returned target when the world goes.
export function makeCloudNoise(renderer: WebGLRenderer): WebGL3DRenderTarget {
  const target = new WebGL3DRenderTarget(SIZE, SIZE, SIZE, { depthBuffer: false })
  const texture = target.texture as Data3DTexture
  texture.wrapS = texture.wrapT = texture.wrapR = RepeatWrapping
  texture.minFilter = texture.magFilter = LinearFilter
  texture.generateMipmaps = false
  const material = new ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader,
    uniforms: { uZ: { value: 0 } },
  })
  const scene = new Scene()
  const geometry = new PlaneGeometry(2, 2)
  scene.add(new Mesh(geometry, material))
  const camera = new OrthographicCamera()
  const before = renderer.getRenderTarget()
  for (let layer = 0; layer < SIZE; layer++) {
    material.uniforms.uZ.value = (layer + 0.5) / SIZE
    renderer.setRenderTarget(target, layer)
    renderer.render(scene, camera)
  }
  renderer.setRenderTarget(before)
  geometry.dispose()
  material.dispose()
  return target
}
