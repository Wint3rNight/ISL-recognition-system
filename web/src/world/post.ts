// The passes that make a frame: the scene (sky and mountains), then any passes that work on it (the clouds), then a
// scene drawn over all that (the birds, which are always nearer than the clouds), then the finish over the whole frame: glow around the brightest parts, tone mapping that keeps the sky's colours, a soft
// vignette and a little film grain, all in one effect pass.

import { HalfFloatType, type Camera, type Scene, type WebGLRenderer } from 'three'
import { BloomEffect, EffectComposer, EffectPass, NoiseEffect, RenderPass, ToneMappingEffect, ToneMappingMode, VignetteEffect, type Pass } from 'postprocessing'

export interface Post {
  render(deltaTime: number): void
  // whether the scene over the frame (the birds) is drawn: off while there's nothing in it, so it costs nothing
  showFront(show: boolean): void
  setSize(width: number, height: number): void
  dispose(): void
}

export function createPost(renderer: WebGLRenderer, scene: Scene, camera: Camera, middle: Pass[] = [], front: Scene | null = null): Post {
  const composer = new EffectComposer(renderer, {
    multisampling: Math.min(4, renderer.capabilities.maxSamples),
    frameBufferType: HalfFloatType,
  })
  composer.addPass(new RenderPass(scene, camera))
  for (const pass of middle) composer.addPass(pass)
  // over the frame so far: only the depth is cleared, and the scene's depth (which the clouds read) is left alone
  const over = front ? new RenderPass(front, camera) : null
  if (over) {
    over.clearPass.setClearFlags(false, true, false)
    over.needsDepthBlit = false
    over.enabled = false
    composer.addPass(over)
  }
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
    showFront: (show) => {
      if (over) over.enabled = show
    },
    setSize: (width, height) => composer.setSize(width, height, false),
    dispose: () => composer.dispose(),
  }
}
