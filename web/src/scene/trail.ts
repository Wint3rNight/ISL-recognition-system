// Where the pointer wiped the mist: a small grey canvas the sky shader reads, fading back over a few seconds.

export class Trail {
  readonly canvas = document.createElement('canvas')
  private ctx = this.canvas.getContext('2d')
  dirty = true
  private life = 0
  private tick = 0

  resize(): void {
    this.canvas.height = 96
    this.canvas.width = Math.max(1, Math.round((96 * innerWidth) / innerHeight))
    if (!this.ctx) return
    this.ctx.fillStyle = '#000'
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)
    this.dirty = true
  }

  // A soft round wipe at a point on the screen.
  stamp(cx: number, cy: number, radius: number, strength: number): void {
    if (!this.ctx) return
    const k = this.canvas.height / innerHeight
    const x = cx * k
    const y = cy * k
    const r = Math.max(1, radius * k)
    const g = this.ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, `rgba(255,255,255,${strength})`)
    g.addColorStop(1, 'rgba(255,255,255,0)')
    this.ctx.fillStyle = g
    this.ctx.beginPath()
    this.ctx.arc(x, y, r, 0, 6.283)
    this.ctx.fill()
    this.dirty = true
    this.life = 4
  }

  // Lets the mist creep back: a little every third frame, until nothing is left.
  fade(dt: number): void {
    if (this.life <= 0 || !this.ctx) return
    this.life -= dt
    if (++this.tick % 3) return
    this.ctx.fillStyle = this.life <= 0 ? '#000' : 'rgba(0,0,0,0.05)'
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)
    this.dirty = true
  }

  get active(): boolean {
    return this.life > 0
  }
}
