/**
 * High-Performance 2D Canvas Engine optimized for ProMotion (60-120Hz) iPad visual training.
 * Strictly uses delta-time scaling for uniform math trajectories, high-DPI retina compensation,
 * and tracks active reaction speed/accuracy taps.
 */
export class CanvasEngine {
  constructor(canvasElement, onBeatCallback, onStatLoggedCallback) {
    this.canvas = canvasElement;
    this.ctx = canvasElement.getContext('2d');
    
    // Core callbacks
    this.onBeat = onBeatCallback || (() => {});
    this.onStatLogged = onStatLoggedCallback || (() => {});
    
    // Engine State
    this.running = false;
    this.lastTime = 0;
    this.elapsedTime = 0;
    
    // Configurable Settings
    this.exercise = 'horizontal_saccades';
    this.speed = 1.0; // Hz speed for continuous pursuits
    this.targetSize = 40; // logical pixels
    this.targetColor = '#00f2fe'; // active theme hex
    this.targetStyle = 'dot'; // dot, bullseye, letter
    this.interactive = false; // tap-reaction mode
    this.bpm = 60; // metronome BPM
    
    // Audio Metronome Sync Accumulator
    this.beatAccumulator = 0;
    this.jumpAccumulator = 0;
    
    // Saccade & Visual target current position (logical scale: 0.0 to 1.0)
    this.targetX = 0.5;
    this.targetY = 0.5;
    
    // State indicators specific to exercises
    this.saccadeSide = 0; // 0 = left/top, 1 = right/bottom
    this.letterIndex = 0;
    this.letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'N', 'P', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z'];
    this.activeLetter = 'A';
    this.letterTimer = 0;
    this.activeLetterScale = 1.0; // Initialize scale factor to prevent initial frame size jumps
    
    // Interactive reaction session stats
    this.lastJumpTime = 0;
    this.reactionLogged = false;
    this.sessionTaps = 0;
    this.sessionHits = 0;
    this.sessionReactionSum = 0;
    
    // Touch splash animations
    this.splashes = [];
    
    // Bind touch/click handler
    this.canvas.addEventListener('mousedown', (e) => this.handlePointerDown(e));
    this.canvas.addEventListener('touchstart', (e) => {
      e.preventDefault(); // Prevents scroll/zoom delay on iPad
      if (e.touches && e.touches[0]) {
        this.handlePointerDown(e.touches[0]);
      }
    }, { passive: false });
    
    // Auto-setup resolution and track container transitions in real time
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('load', () => this.resize());
    
    // Modern ResizeObserver to guarantee fluid transitions during sidebar fold animations
    if (window.ResizeObserver) {
      this.resizeObserver = new ResizeObserver(() => {
        requestAnimationFrame(() => this.resize());
      });
      this.resizeObserver.observe(this.canvas.parentNode);
    }
  }

  /**
   * Adjusts Canvas coordinates for physical Retina High-DPI screens
   */
  resize() {
    const rect = this.canvas.parentNode.getBoundingClientRect();
    this.width = rect.width;
    this.height = rect.height;
    
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    
    this.canvas.width = this.width * window.devicePixelRatio;
    this.canvas.height = this.height * window.devicePixelRatio;
    
    this.ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
    
    this.draw();
  }

  /**
   * Starts the animation loop
   */
  start() {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.lastJumpTime = this.lastTime;
    this.reactionLogged = false;
    this.resetStats();
    
    // Perform initial metronome trigger
    this.triggerBeat(this.targetX);
    
    requestAnimationFrame((t) => this.loop(t));
  }

  /**
   * Pauses the animation loop
   */
  stop() {
    this.running = false;
  }

  /**
   * Resets active practice speed statistics
   */
  resetStats() {
    this.sessionTaps = 0;
    this.sessionHits = 0;
    this.sessionReactionSum = 0;
    this.splashes = [];
  }

  /**
   * Main game loop running at ProMotion refresh rates (up to 120 FPS)
   */
  loop(timestamp) {
    if (!this.running) return;
    
    const delta = (timestamp - this.lastTime) / 1000.0; // Seconds
    this.lastTime = timestamp;
    
    this.update(delta, timestamp);
    this.draw();
    
    requestAnimationFrame((t) => this.loop(t));
  }

  /**
   * Coordinate math updates for all 9 exercises
   */
  update(delta, timestamp) {
    this.elapsedTime += delta;
    
    // 1. General Metronome Beep pacing (continuous clock beats)
    const beatInterval = 60.0 / this.bpm; // Time per beat in seconds
    this.beatAccumulator += delta;
    if (this.beatAccumulator >= beatInterval) {
      this.beatAccumulator -= beatInterval;
      // In pursuits, continuous metronome clicks track the target's current position
      if (!this.isSaccadeExercise()) {
        this.triggerBeat(this.targetX);
      }
    }
    
    // 2. Click Splash animation decays
    this.splashes = this.splashes.filter(s => {
      s.life -= delta * 4; // decay over 250ms
      return s.life > 0;
    });

    // 3. Exercise-specific trajectory calculations
    switch (this.exercise) {
      case 'horizontal_saccades':
        this.updateSaccades(delta, beatInterval, true);
        break;
        
      case 'vertical_saccades':
        this.updateSaccades(delta, beatInterval, false);
        break;
        
      case 'circular_pursuit': {
        // Comfortable orbital path taking up 80% of vertical screen space
        const radius = Math.min(this.width, this.height) * 0.40;
        const directionMultiplier = this.reverseDirection ? -1 : 1;
        const speedRad = directionMultiplier * this.speed * 2 * Math.PI * this.elapsedTime;
        this.targetX = 0.5 + (radius * Math.cos(speedRad)) / this.width;
        this.targetY = 0.5 + (radius * Math.sin(speedRad)) / this.height;
        break;
      }
      
      case 'rectangular_pursuit': {
        // Stretched perimeter utilizing 84% width and safe 68% height bounds to stay clear of top HUD limits
        const wMargin = 0.08;
        const hMargin = 0.16; // 16% margin avoids top and bottom edges
        const activeWidth = 1.0 - 2 * wMargin;
        const activeHeight = 1.0 - 2 * hMargin;
        const perimeter = 2 * (activeWidth + activeHeight);
        
        // Target moves smoothly along the path length
        let pathPosition = (this.speed * 0.25 * this.elapsedTime) % 1.0;
        if (this.reverseDirection) {
          pathPosition = (1.0 - pathPosition) % 1.0;
        }
        const currentLength = pathPosition * perimeter;
        
        if (currentLength < activeWidth) {
          // Top line (left to right)
          this.targetX = wMargin + currentLength;
          this.targetY = hMargin;
        } else if (currentLength < activeWidth + activeHeight) {
          // Right line (top to bottom)
          this.targetX = 1.0 - wMargin;
          this.targetY = hMargin + (currentLength - activeWidth);
        } else if (currentLength < 2 * activeWidth + activeHeight) {
          // Bottom line (right to left)
          this.targetX = (1.0 - wMargin) - (currentLength - activeWidth - activeHeight);
          this.targetY = 1.0 - hMargin;
        } else {
          // Left line (bottom to top)
          this.targetX = wMargin;
          this.targetY = (1.0 - hMargin) - (currentLength - 2 * activeWidth - activeHeight);
        }
        break;
      }
      
      case 'figure_eight_pursuit': {
        // Lemniscate of Bernoulli - stretched horizontally and vertically to fill screen
        const directionMultiplier = this.reverseDirection ? -1 : 1;
        const angle = directionMultiplier * this.speed * 1.2 * this.elapsedTime;
        const rx = this.width * 0.42;
        const ry = this.height * 0.32; // Kept within vertical comfort margins
        
        const denom = 1 + Math.sin(angle) * Math.sin(angle);
        const scaleX = rx * Math.cos(angle);
        const scaleY = ry * Math.sin(angle) * Math.cos(angle) * 1.8; // vertical loop stretch factor
        
        this.targetX = 0.5 + scaleX / denom / this.width;
        this.targetY = 0.5 + scaleY / denom / this.height;
        break;
      }
      
      case 'diagonal_pursuit': {
        // Safe corner-to-corner diagonal sweep avoiding extreme top/bottom bounds
        const t = (this.speed * 0.4 * this.elapsedTime) % 2.0;
        const linearFactor = t < 1.0 ? t : 2.0 - t;
        
        const startX = 0.08, startY = 0.15; // 15% vertical margin keeps it safely under HUD
        const endX = 0.92, endY = 0.85;
        
        this.targetX = startX + (endX - startX) * linearFactor;
        this.targetY = startY + (endY - startY) * linearFactor;
        break;
      }
      
      case 'letter_pursuit': {
        // Wide cognitive Lissajous sweep with randomized target bubble sizing
        const rx = this.width * 0.42;
        const ry = this.height * 0.35; // Kept safely under HUD limits
        const directionMultiplier = this.reverseDirection ? -1 : 1;
        const speedRad = directionMultiplier * this.speed * 0.8 * this.elapsedTime;
        this.targetX = 0.5 + (rx * Math.cos(speedRad)) / this.width;
        this.targetY = 0.5 + (ry * Math.sin(speedRad * 0.5)) / this.height;
        
        // Tick new letter every 1.0s
        this.letterTimer += delta;
        if (this.letterTimer >= 1.0) {
          this.letterTimer = 0;
          this.letterIndex = (this.letterIndex + 1) % this.letters.length;
          this.activeLetter = this.letters[Math.floor(Math.random() * this.letters.length)];
          
          // Randomize letter bubble sizing between 0.6x and 1.4x of the base target size
          this.activeLetterScale = 0.6 + Math.random() * 0.8;
        }
        break;
      }
      
      case 'depth_simulator': {
        // Concentric depth expansion, moving Z-focus (3D size effect)
        this.targetX = 0.5;
        this.targetY = 0.5;
        // Size scale oscillates
        const depthAngle = this.speed * 1.5 * this.elapsedTime;
        this.depthScale = 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(depthAngle));
        break;
      }
      
      case 'rest_reset': {
        // Relaxation phase - 4 seconds breathe in, 4 hold, 4 breathe out, 4 hold
        const breathCycle = this.elapsedTime % 16.0;
        this.restPhrase = '';
        if (breathCycle < 4.0) {
          this.restPhrase = 'Breathe In';
          this.restPulse = breathCycle / 4.0; // expand
        } else if (breathCycle < 8.0) {
          this.restPhrase = 'Hold';
          this.restPulse = 1.0; // peak
        } else if (breathCycle < 12.0) {
          this.restPhrase = 'Breathe Out';
          this.restPulse = 1.0 - ((breathCycle - 8.0) / 4.0); // contract
        } else {
          this.restPhrase = 'Hold';
          this.restPulse = 0.0; // flat minimum
        }
        break;
      }
    }
  }

  /**
   * Helper that checks if current exercise is a discrete saccadic jump
   */
  isSaccadeExercise() {
    return this.exercise === 'horizontal_saccades' || this.exercise === 'vertical_saccades';
  }

  /**
   * Discrete jump engine matching metronome click interval timings
   */
  updateSaccades(delta, beatInterval, isHorizontal) {
    this.jumpAccumulator += delta;
    if (this.jumpAccumulator >= beatInterval) {
      this.jumpAccumulator -= beatInterval;
      
      // Perform discrete jump - stretched to 92% screen width, comfortable 84% screen height
      this.saccadeSide = this.saccadeSide === 0 ? 1 : 0;
      const margin = 0.08;
      const vMargin = 0.16; // Comfortable vertical margin to stay clear of top HUD limit
      
      if (isHorizontal) {
        this.targetX = this.saccadeSide === 0 ? margin : (1.0 - margin);
        this.targetY = 0.5;
      } else {
        this.targetX = 0.5;
        this.targetY = this.saccadeSide === 0 ? vMargin : (1.0 - vMargin);
      }
      
      // Audio beat triggers exactly on visual jumps
      this.triggerBeat(this.targetX);
      
      // Mark reaction speed tracking ready for new target position
      this.lastJumpTime = performance.now();
      this.reactionLogged = false;
    }
  }

  /**
   * Triggers the metronome chime and pans coordinate values
   */
  triggerBeat(xCoord) {
    this.onBeat(xCoord);
  }

  /**
   * Pointer Click/Touch Reaction Handler
   */
  handlePointerDown(coords) {
    if (!this.running || this.exercise === 'rest_reset') return;
    
    const canvasBounds = this.canvas.getBoundingClientRect();
    const clickX = coords.clientX - canvasBounds.left;
    const clickY = coords.clientY - canvasBounds.top;
    
    const realTargetX = this.targetX * this.width;
    const realTargetY = this.targetY * this.height;
    
    // Distance math in logical pixels
    const distance = Math.hypot(clickX - realTargetX, clickY - realTargetY);
    
    // Threshold is 1.8x target size or minimum 65px for touch ergonomics on iPad
    const threshold = Math.max(65, this.targetSize * 1.8);
    const hit = distance <= threshold;
    
    this.sessionTaps++;
    
    // Add micro-splash visual animation at tap point
    this.splashes.push({
      x: clickX,
      y: clickY,
      hit: hit,
      life: 1.0
    });
    
    if (this.interactive && hit) {
      this.sessionHits++;
      
      // Log reaction timings
      if (this.isSaccadeExercise()) {
        if (!this.reactionLogged) {
          const reactionTimeMs = performance.now() - this.lastJumpTime;
          this.sessionReactionSum += reactionTimeMs;
          this.reactionLogged = true;
          
          this.onStatLogged({
            accuracy: Math.round((this.sessionHits / this.sessionTaps) * 100),
            reaction: Math.round(this.sessionReactionSum / this.sessionHits)
          });
        }
      } else {
        // Continuous pursuit active logging
        const avgDistanceOffset = Math.round(distance);
        this.onStatLogged({
          accuracy: Math.round((this.sessionHits / this.sessionTaps) * 100),
          reaction: avgDistanceOffset // Used in continuous pursuit as accuracy distance error
        });
      }
    } else if (this.interactive) {
      // Missed tap
      this.onStatLogged({
        accuracy: Math.round((this.sessionHits / this.sessionTaps) * 100),
        reaction: this.isSaccadeExercise() 
          ? (this.sessionHits > 0 ? Math.round(this.sessionReactionSum / this.sessionHits) : 0)
          : Math.round(distance)
      });
    }
  }

  /**
   * Main Render Coordinator
   */
  draw() {
    this.ctx.clearRect(0, 0, this.width, this.height);
    
    // 1. Draw exercise instruction visual templates (grids, paths)
    this.drawBackgroundTemplates();
    
    // 2. Draw target visual marker
    if (this.exercise !== 'rest_reset') {
      this.drawTarget();
    } else {
      this.drawRestScreen();
    }
    
    // 3. Draw pointer interaction animations
    this.drawSplashes();
  }

  /**
   * Draws guidance grids and templates to help eyes predict tracking channels
   */
  drawBackgroundTemplates() {
    this.ctx.save();
    this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    this.ctx.lineWidth = 1;
    
    // Central focal crosshair lines
    this.ctx.beginPath();
    this.ctx.moveTo(this.width * 0.5, 0);
    this.ctx.lineTo(this.width * 0.5, this.height);
    this.ctx.moveTo(0, this.height * 0.5);
    this.ctx.lineTo(this.width, this.height * 0.5);
    this.ctx.stroke();
    
    // Exercise specific guides
    this.ctx.lineWidth = 2;
    if (this.exercise === 'horizontal_saccades') {
      const margin = 0.08;
      this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.025)';
      this.ctx.beginPath();
      this.ctx.moveTo(this.width * margin, this.height * 0.5);
      this.ctx.lineTo(this.width * (1.0 - margin), this.height * 0.5);
      this.ctx.stroke();
      
      // Draw anchor indicator nodes
      this.ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
      this.ctx.beginPath();
      this.ctx.circleX = this.width * margin;
      this.ctx.arc(this.width * margin, this.height * 0.5, 8, 0, 2*Math.PI);
      this.ctx.arc(this.width * (1.0 - margin), this.height * 0.5, 8, 0, 2*Math.PI);
      this.ctx.fill();
    } else if (this.exercise === 'vertical_saccades') {
      const margin = 0.08;
      this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.025)';
      this.ctx.beginPath();
      this.ctx.moveTo(this.width * 0.5, this.height * margin);
      this.ctx.lineTo(this.width * 0.5, this.height * (1.0 - margin));
      this.ctx.stroke();
      
      this.ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
      this.ctx.beginPath();
      this.ctx.arc(this.width * 0.5, this.height * margin, 8, 0, 2*Math.PI);
      this.ctx.arc(this.width * 0.5, this.height * (1.0 - margin), 8, 0, 2*Math.PI);
      this.ctx.fill();
    } else if (this.exercise === 'circular_pursuit') {
      const radius = Math.min(this.width, this.height) * 0.44;
      this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.015)';
      this.ctx.beginPath();
      this.ctx.arc(this.width * 0.5, this.height * 0.5, radius, 0, 2*Math.PI);
      this.ctx.stroke();
    } else if (this.exercise === 'rectangular_pursuit') {
      const wMargin = 0.08;
      const hMargin = 0.08;
      this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.015)';
      this.ctx.strokeRect(this.width * wMargin, this.height * hMargin, this.width * (1.0 - 2*wMargin), this.height * (1.0 - 2*hMargin));
    } else if (this.exercise === 'figure_eight_pursuit') {
      // Draw static lemniscate trajectory path - stretched
      this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.012)';
      this.ctx.beginPath();
      const rx = this.width * 0.42;
      const ry = this.height * 0.42;
      for (let i = 0; i <= 100; i++) {
        const angle = (i / 100) * 2 * Math.PI;
        const denom = 1 + Math.sin(angle) * Math.sin(angle);
        const x = this.width * 0.5 + (rx * Math.cos(angle)) / denom;
        const y = this.height * 0.5 + (ry * Math.sin(angle) * Math.cos(angle) * 1.8) / denom;
        if (i === 0) this.ctx.moveTo(x, y);
        else this.ctx.lineTo(x, y);
      }
      this.ctx.closePath();
      this.ctx.stroke();
    } else if (this.exercise === 'depth_simulator') {
      // Draw grid lines representing 3D visual tunnel
      this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.018)';
      const corners = [
        [0,0], [this.width, 0], [this.width, this.height], [0, this.height],
        [this.width*0.25, this.height*0.25], [this.width*0.75, this.height*0.25],
        [this.width*0.75, this.height*0.75], [this.width*0.25, this.height*0.75]
      ];
      corners.forEach(c => {
        this.ctx.beginPath();
        this.ctx.moveTo(this.width*0.5, this.height*0.5);
        this.ctx.lineTo(c[0], c[1]);
        this.ctx.stroke();
      });
      // Concentric structural rectangles
      for (let i = 1; i <= 4; i++) {
        const f = i * 0.22;
        this.ctx.strokeRect(
          this.width * 0.5 * (1 - f),
          this.height * 0.5 * (1 - f),
          this.width * f,
          this.height * f
        );
      }
    }
    
    this.ctx.restore();
  }

  /**
   * Draws visual target shapes based on active style settings (Solid Dot, Bullseye, Changing Letter)
   */
  drawTarget() {
    const x = this.targetX * this.width;
    const y = this.targetY * this.height;
    
    // Scale target sizing in real time for depth/letter simulations
    let activeRadius = this.targetSize * 0.5;
    if (this.exercise === 'depth_simulator') {
      activeRadius = this.targetSize * 1.5 * this.depthScale;
    } else if (this.exercise === 'letter_pursuit' && this.activeLetterScale) {
      activeRadius = this.targetSize * 0.5 * this.activeLetterScale;
    }
      
    this.ctx.save();
    
    // Apply clean glowing drop-shadow overlays
    this.ctx.shadowBlur = 15;
    this.ctx.shadowColor = this.targetColor;
    
    if (this.targetStyle === 'dot') {
      // Premium solid color gradient target
      const grad = this.ctx.createRadialGradient(x, y, 0, x, y, activeRadius);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.2, this.targetColor);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      
      this.ctx.fillStyle = grad;
      this.ctx.beginPath();
      this.ctx.arc(x, y, activeRadius, 0, 2 * Math.PI);
      this.ctx.fill();
      
    } else if (this.targetStyle === 'bullseye') {
      // High-precision concentric targets
      this.ctx.strokeStyle = this.targetColor;
      this.ctx.lineWidth = 3;
      
      // Outer ring
      this.ctx.beginPath();
      this.ctx.arc(x, y, activeRadius, 0, 2 * Math.PI);
      this.ctx.stroke();
      
      // Inner ring
      this.ctx.lineWidth = 2;
      this.ctx.beginPath();
      this.ctx.arc(x, y, activeRadius * 0.55, 0, 2 * Math.PI);
      this.ctx.stroke();
      
      // Central pinpoint dot
      this.ctx.fillStyle = '#ffffff';
      this.ctx.beginPath();
      this.ctx.arc(x, y, 3, 0, 2 * Math.PI);
      this.ctx.fill();
      
    } else if (this.targetStyle === 'letter') {
      // High contrast text tracker (draws solid neon background bubble with black text)
      this.ctx.fillStyle = this.targetColor;
      this.ctx.beginPath();
      this.ctx.arc(x, y, activeRadius, 0, 2 * Math.PI);
      this.ctx.fill();
      
      // Draw centered character glyph
      this.ctx.shadowBlur = 0; // Turn off glow on inner font to ensure contrast
      this.ctx.fillStyle = '#080c14'; // cyber dark background color
      // Hardcoded standard fonts are required because Canvas ctx.font cannot resolve CSS variables like var(--font-sans)
      this.ctx.font = `bold ${Math.round(activeRadius * 1.25)}px 'Outfit', -apple-system, BlinkMacSystemFont, sans-serif`;
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      
      // Select appropriate letter sequence based on current exercise state
      const char = this.exercise === 'letter_pursuit' ? this.activeLetter : 'V';
      this.ctx.fillText(char, x, y);
    }
    
    this.ctx.restore();
  }

  /**
   * Renders the Rest Reset respiration pacing canvas overlay
   */
  drawRestScreen() {
    const cx = this.width * 0.5;
    const cy = this.height * 0.5;
    
    this.ctx.save();
    
    // Breathing expanding circle
    const breathRadius = 60 + 100 * this.restPulse;
    
    const breathGrad = this.ctx.createRadialGradient(cx, cy, 0, cx, cy, breathRadius);
    breathGrad.addColorStop(0, 'rgba(0, 242, 254, 0.45)');
    breathGrad.addColorStop(0.5, 'rgba(138, 43, 226, 0.15)');
    breathGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    
    this.ctx.fillStyle = breathGrad;
    this.ctx.beginPath();
    this.ctx.arc(cx, cy, breathRadius, 0, 2 * Math.PI);
    this.ctx.fill();
    
    // Glow border ring outline
    this.ctx.strokeStyle = 'rgba(0, 242, 254, 0.35)';
    this.ctx.lineWidth = 2;
    this.ctx.shadowBlur = 20;
    this.ctx.shadowColor = '#00f2fe';
    this.ctx.beginPath();
    this.ctx.arc(cx, cy, breathRadius, 0, 2 * Math.PI);
    this.ctx.stroke();
    
    this.ctx.restore();
  }

  /**
   * Draws responsive user touch/click visual splashes
   */
  drawSplashes() {
    this.ctx.save();
    this.splashes.forEach(s => {
      const radius = 30 * (1.0 - s.life);
      this.ctx.strokeStyle = s.hit ? 'rgba(57, 255, 20, ' + s.life + ')' : 'rgba(255, 0, 127, ' + s.life + ')';
      this.ctx.lineWidth = 3;
      
      // Central indicator dot
      this.ctx.fillStyle = this.ctx.strokeStyle;
      this.ctx.beginPath();
      this.ctx.arc(s.x, s.y, 4, 0, 2 * Math.PI);
      this.ctx.fill();
      
      // Outer expanding rings
      this.ctx.beginPath();
      this.ctx.arc(s.x, s.y, radius + 5, 0, 2 * Math.PI);
      this.ctx.stroke();
    });
    this.ctx.restore();
  }
}
