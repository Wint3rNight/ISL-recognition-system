// The passes that make a frame: the scene (sky and mountains), then any passes that work on it (the clouds), then the
// finish over the whole frame: glow around the brightest parts, tone mapping that keeps the sky's colours, a soft
// vignette and a little film grain, all in one effect pass.

import { HalfFloatType, type Camera, type Scene, type WebGLRenderer } from 'three'
import { BloomEffect, EffectComposer, EffectPass, NoiseEffect, RenderPass, ToneMappingEffect, ToneMappingMode, VignetteEffect, type Pass } from 'postprocessing'

export interface Post {
  render(deltaTime: number): void
  setSize(width: number, height: number): void
  dispose(): void
}

export function createPost(renderer: WebGLRenderer, scene: Scene, camera: Camera, middle: Pass[] = []): Post {
  const composer = new EffectComposer(renderer, {
    multisampling: Math.min(4, renderer.capabilities.maxSamples),
    frameBufferType: HalfFloatType,
  })
  composer.addPass(new RenderPass(scene, camera))
  for (const pass of middle) composer.addPass(pass)
  const bloom = new BloomEffect({ mipmapBlur: true, intensity: 0.9, luminanceThreshold: 0.8, luminanceSmoothing: 0.25, radius: 0.75 })
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL })
  const vignette = new VignetteEffect({ offset: 0.32, darkness: 0.45 })
  const grain = new NoiseEffect({ premultiply: true })
  grain.blendMode.opacity.value = 0.08
  const finish = new EffectPass(camera, bloom, tone, vignette, grain)
  finish.dithering = true // so the soft gradients don't show bands
  composer.addPass(finish)
  return {
    render: (deltaTime) => composer.render(deltaTime),
    setSize: (width, height) => composer.setSize(width, height, false),
    dispose: () => composer.dispose(),
  }
}
