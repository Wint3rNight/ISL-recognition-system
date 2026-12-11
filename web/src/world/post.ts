// The passes that make a frame: the scene (sky and mountains), then any passes that work on it (the clouds), then the
// scenes drawn over all that, each with its own camera (the finale's Earth, which needs to see much further; the
// birds, always nearer than the clouds), then the finish over the whole frame: smoothed edges, glow around the brightest
// parts, tone mapping that keeps the sky's colours, a soft vignette and a little film grain, all in one effect pass.
//
// Edges are smoothed by SMAA (it finds them in the finished picture and blends across them) rather than by drawing
// every pixel four times over (multisampling): with multisampling every full-screen pass after the scene (the clouds,
// the finish) writes four samples a pixel, which on a laptop's graphics chip cost more than the clouds themselves.

import { HalfFloatType, type Camera, type Scene, type WebGLRenderer } from 'three'
import { BloomEffect, EffectComposer, EffectPass, NoiseEffect, RenderPass, SMAAEffect, SMAAPreset, ToneMappingEffect, ToneMappingMode, VignetteEffect, type Pass } from 'postprocessing'

export interface Post {
  render(deltaTime: number): void
  // whether the `index`th scene over the frame is drawn: off while there's nothing in it, so it costs nothing
  showFront(index: number, show: boolean): void
  setSize(width: number, height: number): void
  dispose(): void
}

export function createPost(renderer: WebGLRenderer, scene: Scene, camera: Camera, middle: Pass[] = [], fronts: { scene: Scene; camera: Camera }[] = []): Post {
  const composer = new EffectComposer(renderer, { multisampling: 0, frameBufferType: HalfFloatType })
  composer.addPass(new RenderPass(scene, camera))
  for (const pass of middle) composer.addPass(pass)
  // over the frame so far: only the depth is cleared, and the scene's depth (which the clouds read) is left alone
  const overs = fronts.map((front) => {
    const over = new RenderPass(front.scene, front.camera)
    over.clearPass.setClearFlags(false, true, false)
    over.needsDepthBlit = false
    over.enabled = false
    composer.addPass(over)
    return over
  })
  const bloom = new BloomEffect({ mipmapBlur: true, intensity: 0.9, luminanceThreshold: 0.8, luminanceSmoothing: 0.25, radius: 0.75 })
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL })
  const vignette = new VignetteEffect({ offset: 0.32, darkness: 0.45 })
  const grain = new NoiseEffect({ premultiply: true })
  grain.blendMode.opacity.value = 0.08
  const edges = new SMAAEffect({ preset: SMAAPreset.HIGH }) // first, so it finds edges before the grain goes on
  const finish = new EffectPass(camera, edges, bloom, tone, vignette, grain)
  finish.dithering = true // so the soft gradients don't show bands
  composer.addPass(finish)
  return {
    render: (deltaTime) => composer.render(deltaTime),
    showFront: (index, show) => {
      overs[index].enabled = show
    },
    setSize: (width, height) => composer.setSize(width, height, false),
    dispose: () => composer.dispose(),
  }
}
