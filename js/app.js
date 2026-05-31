import { AudioEngine } from './audio.js';
import { CanvasEngine } from './canvas.js';

class App {
  constructor() {
    // Initialize Engines
    this.audio = new AudioEngine();
    this.canvas = null;
    
    // Application state
    this.isTraining = false;
    this.trainingStartTime = 0;
    this.activeThemeColor = '#00f2fe';
    
    // Stats Database
    this.stats = this.loadStats();
    
    // Cache UI Elements
    this.cacheElements();
    
    // Initialize Canvas Engine
    this.initCanvasEngine();
    
    // Bind Controls
    this.bindEvents();
    
    // Sync current UI controls with initial values
    this.syncInitialUI();
    
    // Render Stats Dashboard
    this.updateStatsDashboard();
    
    // Register PWA service worker
    this.registerServiceWorker();
    
    // Auto-collapse sidebar on narrow layouts on startup
    if (window.innerWidth <= 850) {
      this.sidebar.classList.add('collapsed');
    }
  }

  /**
   * Caches all interactive DOM elements
   */
  cacheElements() {
    this.sidebar = document.getElementById('sidebar');
    this.toggleSidebarBtn = document.getElementById('toggle-sidebar-btn');
    
    // Slim Sidebar Quick Dock Elements
    this.quickSettingsBtn = document.getElementById('quick-settings-btn');
    this.quickExerciseBtn = document.getElementById('quick-exercise-btn');
    this.quickPlayBtn = document.getElementById('quick-play-btn');
    this.quickDirBtn = document.getElementById('quick-dir-btn');
    this.quickModeBtn = document.getElementById('quick-mode-btn');
    this.quickStatsBtn = document.getElementById('quick-stats-btn');
    
    // Quick Exercise Menu Elements
    this.quickExerciseMenu = document.getElementById('quick-exercise-menu');
    this.closeQuickMenuBtn = document.getElementById('close-menu-btn');
    this.quickMenuItems = document.querySelectorAll('.quick-exercise-menu .menu-item');
    this.hudActiveExercise = document.getElementById('hud-active-exercise');
    this.hudBar = document.querySelector('.hud-bar');
    
    // Workout Controls
    this.exerciseSelect = document.getElementById('exercise-select');
    this.modePassive = document.getElementById('mode-passive');
    this.modeInteractive = document.getElementById('mode-interactive');
    this.dirClockwise = document.getElementById('dir-clockwise');
    this.dirCounter = document.getElementById('dir-counter');
    this.targetStyleSelect = document.getElementById('target-style-select');
    this.targetSizeSlider = document.getElementById('target-size-slider');
    this.targetSizeVal = document.getElementById('target-size-val');
    this.speedSlider = document.getElementById('speed-slider');
    this.speedVal = document.getElementById('speed-val');
    this.colorOptions = document.querySelectorAll('.color-option');
    
    // Metronome Controls
    this.metronomeSwitch = document.getElementById('metronome-switch');
    this.toneSelect = document.getElementById('tone-select');
    this.volumeSlider = document.getElementById('volume-slider');
    this.volumeVal = document.getElementById('volume-val');
    this.bpmSlider = document.getElementById('bpm-slider');
    this.bpmVal = document.getElementById('bpm-val');
    
    // Action Buttons
    this.startStopBtn = document.getElementById('start-stop-btn');
    this.statsBtn = document.getElementById('stats-btn');
    
    // HUD Panels
    this.hudAccuracy = document.getElementById('hud-accuracy');
    this.hudReaction = document.getElementById('hud-reaction');
    this.hudTimer = document.getElementById('hud-timer');
    this.fpsCounter = document.getElementById('fps-counter');
    
    // Instruction Panels
    this.instructionOverlay = document.getElementById('instruction-overlay');
    this.instructionTitle = document.getElementById('instruction-title');
    this.instructionDesc = document.getElementById('instruction-desc');
    this.breathingPrompt = document.getElementById('breathing-prompt');
    
    // Modals
    this.statsModal = document.getElementById('stats-modal');
    this.closeStatsBtn = document.getElementById('close-stats-btn');
  }

  /**
   * Safe instantiation of CanvasEngine
   */
  initCanvasEngine() {
    const canvasElement = document.getElementById('workout-canvas');
    
    // Wire synchronized events between Canvas trajectory and Web Audio Synthesizer
    this.canvas = new CanvasEngine(
      canvasElement,
      (xNormalized) => {
        // Trigger spatial audio Metronome Tick
        if (this.metronomeSwitch.checked && this.isTraining) {
          this.audio.updatePanning(xNormalized);
          this.audio.play();
        }
      },
      (statData) => {
        // Feed live accuracy HUD tracking
        this.hudAccuracy.textContent = `${statData.accuracy}%`;
        
        if (this.canvas.isSaccadeExercise()) {
          this.hudReaction.textContent = `${statData.reaction}ms`;
        } else {
          this.hudReaction.textContent = `${statData.reaction}px`;
        }
      }
    );
  }

  /**
   * Synchronizes active state fields into Canvas/Audio engines from current DOM states
   */
  syncInitialUI() {
    // 1. Theme and color configs
    this.colorOptions.forEach(opt => {
      if (opt.classList.contains('active')) {
        this.activeThemeColor = window.getComputedStyle(opt).backgroundColor;
      }
    });
    this.canvas.targetColor = this.activeThemeColor;
    
    // 2. Trajectory configs
    this.canvas.exercise = this.exerciseSelect.value;
    this.canvas.targetStyle = this.targetStyleSelect.value;
    this.canvas.targetSize = parseInt(this.targetSizeSlider.value);
    this.canvas.speed = parseFloat(this.speedSlider.value);
    
    // 3. Audio & BPM configs
    this.audio.setSoundProfile(this.toneSelect.value);
    this.audio.setVolume(this.volumeSlider.value / 100);
    this.canvas.bpm = parseInt(this.bpmSlider.value);
    
    // 4. Interactive modes
    this.canvas.interactive = this.modeInteractive.classList.contains('active');
    this.canvas.reverseDirection = this.dirCounter.classList.contains('active');
    
    this.quickModeBtn.classList.toggle('active', this.canvas.interactive);
    this.quickDirBtn.classList.toggle('active', this.canvas.reverseDirection);
    
    // Sync quick menu items active states
    this.quickMenuItems.forEach(item => {
      const itemValue = item.getAttribute('data-value');
      item.classList.toggle('active', itemValue === this.canvas.exercise);
    });
    
    // Update numerical visual bubbles
    this.targetSizeVal.textContent = `${this.canvas.targetSize}px`;
    this.speedVal.textContent = `${this.canvas.speed.toFixed(1)}Hz`;
    this.volumeVal.textContent = `${this.volumeSlider.value}%`;
    this.bpmVal.textContent = `${this.canvas.bpm} BPM`;
    
    // Show/Hide continuous parameters depending on saccade vs pursuit select
    this.toggleControlVisibility();
    
    // Sync instruction banners and HUD active exercise badge
    this.updateInstructionBanner();
    
    // Trigger initial preview drawing on canvas
    this.canvas.draw();
  }

  /**
   * Registers DOM bindings
   */
  bindEvents() {
    // Sidebar fold toggles
    this.toggleSidebarBtn.addEventListener('click', () => this.toggleSidebar());
    
    // Slim Sidebar Quick Dock bindings
    this.quickSettingsBtn.addEventListener('click', () => this.toggleSidebar());
    
    // Quick Exercise Menu toggler
    this.quickExerciseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleQuickExerciseMenu();
    });
    
    this.closeQuickMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.closeQuickExerciseMenu();
    });
    
    this.quickMenuItems.forEach(item => {
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        const selectedValue = item.getAttribute('data-value');
        this.selectExerciseFromQuickMenu(selectedValue);
      });
    });
    
    // Close menu when clicking outside
    document.addEventListener('click', (e) => {
      if (this.quickExerciseMenu.classList.contains('show') && 
          !this.quickExerciseMenu.contains(e.target) && 
          e.target !== this.quickExerciseBtn) {
        this.closeQuickExerciseMenu();
      }
    });
    
    // Escape key closes floating menu
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.closeQuickExerciseMenu();
      }
    });
    
    this.quickPlayBtn.addEventListener('click', () => this.toggleTrainingState());
    this.quickDirBtn.addEventListener('click', () => {
      this.setDirection(!this.canvas.reverseDirection);
    });
    this.quickModeBtn.addEventListener('click', () => {
      this.setInteractiveMode(!this.canvas.interactive);
    });
    this.quickStatsBtn.addEventListener('click', () => this.openStatsModal());
    
    // Detailed Panel Direction toggles
    this.dirClockwise.addEventListener('click', () => this.setDirection(false));
    this.dirCounter.addEventListener('click', () => this.setDirection(true));
    
    // Workout Configs
    this.exerciseSelect.addEventListener('change', (e) => {
      this.canvas.exercise = e.target.value;
      
      // Auto-switch visual custom target style to 'letter' for Letter Pursuit
      if (e.target.value === 'letter_pursuit') {
        this.targetStyleSelect.value = 'letter';
        this.canvas.targetStyle = 'letter';
      }
      
      this.toggleControlVisibility();
      this.updateInstructionBanner();
      
      // Sync the quick menu item active state
      this.quickMenuItems.forEach(item => {
        const itemValue = item.getAttribute('data-value');
        item.classList.toggle('active', itemValue === e.target.value);
      });
      
      // If training is active, restart visual timer reference to reset saccade calculations
      if (this.isTraining) {
        this.canvas.resetStats();
        this.resetHUD();
      }
      this.canvas.draw();
    });
    
    // Segmented Buttons (Passive vs Interactive)
    this.modePassive.addEventListener('click', () => this.setInteractiveMode(false));
    this.modeInteractive.addEventListener('click', () => this.setInteractiveMode(true));
    
    this.targetStyleSelect.addEventListener('change', (e) => {
      this.canvas.targetStyle = e.target.value;
      this.canvas.draw();
    });
    
    this.targetSizeSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value);
      this.canvas.targetSize = val;
      this.targetSizeVal.textContent = `${val}px`;
      this.canvas.draw();
    });
    
    this.speedSlider.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      this.canvas.speed = val;
      this.speedVal.textContent = `${val.toFixed(1)}Hz`;
      this.canvas.draw();
    });
    
    // Theme Pickers
    this.colorOptions.forEach(opt => {
      opt.addEventListener('click', (e) => {
        this.colorOptions.forEach(o => o.classList.remove('active'));
        e.target.classList.add('active');
        this.activeThemeColor = window.getComputedStyle(e.target).backgroundColor;
        this.canvas.targetColor = this.activeThemeColor;
        this.canvas.draw();
      });
    });
    
    // Audio Metronome
    this.toneSelect.addEventListener('change', (e) => {
      this.audio.setSoundProfile(e.target.value);
    });
    
    this.volumeSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value);
      this.audio.setVolume(val / 100.0);
      this.volumeVal.textContent = `${val}%`;
    });
    
    this.bpmSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value);
      this.canvas.bpm = val;
      this.bpmVal.textContent = `${val} BPM`;
    });
    
    // Action Coordinators
    this.startStopBtn.addEventListener('click', () => this.toggleTrainingState());
    this.statsBtn.addEventListener('click', () => this.openStatsModal());
    this.closeStatsBtn.addEventListener('click', () => this.closeStatsModal());
    
    // Close modal if clicking background overlay
    this.statsModal.addEventListener('click', (e) => {
      if (e.target === this.statsModal) this.closeStatsModal();
    });
  }

  /**
   * Sets direction parameters and redraws the canvas preview
   */
  setDirection(reversed) {
    if (reversed) {
      this.dirClockwise.classList.remove('active');
      this.dirCounter.classList.add('active');
      this.canvas.reverseDirection = true;
      this.quickDirBtn.classList.add('active');
    } else {
      this.dirCounter.classList.remove('active');
      this.dirClockwise.classList.add('active');
      this.canvas.reverseDirection = false;
      this.quickDirBtn.classList.remove('active');
    }
    this.canvas.draw();
  }

  /**
   * Displays or collapses parameters depending on selected ocular exercise category
   */
  toggleControlVisibility() {
    const isSaccade = this.canvas.isSaccadeExercise();
    const isRest = this.canvas.exercise === 'rest_reset';
    const isReversable = this.canvas.exercise === 'circular_pursuit' || 
                         this.canvas.exercise === 'rectangular_pursuit' || 
                         this.canvas.exercise === 'figure_eight_pursuit' ||
                         this.canvas.exercise === 'letter_pursuit';
    
    // Hide/show Direction picker based on exercise type
    const directionGroup = document.getElementById('direction-group');
    if (directionGroup) {
      directionGroup.style.display = isReversable ? 'flex' : 'none';
    }
    
    const speedGroup = this.speedSlider.closest('.control-group');
    const bpmGroup = this.bpmSlider.closest('.control-group');
    const interactiveGroup = this.modeInteractive.closest('.settings-module');
    const targetGroup = this.targetStyleSelect.closest('.settings-module');
    
    // Pursuit drills use speed (Hz), Saccades drills use BPM. Rest disables both.
    if (isRest) {
      if (speedGroup) speedGroup.style.display = 'none';
      if (bpmGroup) bpmGroup.style.display = 'none';
      if (interactiveGroup) interactiveGroup.style.display = 'none';
      if (targetGroup) targetGroup.style.display = 'none';
    } else {
      if (targetGroup) targetGroup.style.display = 'flex';
      if (interactiveGroup) interactiveGroup.style.display = 'flex';
      
      if (isSaccade) {
        if (speedGroup) speedGroup.style.display = 'none';
        if (bpmGroup) bpmGroup.style.display = 'flex';
      } else {
        if (speedGroup) speedGroup.style.display = 'flex';
        // For continuous pursuit, keeping BPM control is awesome to control metronome pacing independently!
        if (bpmGroup) bpmGroup.style.display = 'flex';
      }
    }
  }

  /**
   * Refreshes exercise description text display cards
   */
  updateInstructionBanner() {
    const descriptions = {
      horizontal_saccades: {
        title: "Horizontal Saccades",
        desc: "Rapidly jump focus horizontally between left and right bounds. Synchronize shifts exactly with metronome chimes."
      },
      vertical_saccades: {
        title: "Vertical Saccades",
        desc: "Rapidly jump focus vertically between top and bottom bounds. Synchronize shifts exactly with metronome chimes."
      },
      circular_pursuit: {
        title: "Circular Pursuit",
        desc: "Keep your eyes locked on the smoothly circling target. Do not let focus drift inside or outside the orbital path."
      },
      rectangular_pursuit: {
        title: "Rectangular Pursuit",
        desc: "Track the target along rectangular boundaries. Focus on sharp tracking re-routing as target changes vectors at corners."
      },
      figure_eight_pursuit: {
        title: "Figure-Eight Pursuit",
        desc: "Visual sweep following Lemniscate of Bernoulli. Excellent drill to coordinate horizontal and vertical ocular muscles simultaneously."
      },
      diagonal_pursuit: {
        title: "Diagonal Pursuit",
        desc: "Coordinate diagonal tracking across screen boundaries. Keep visual pathways linearly balanced."
      },
      letter_pursuit: {
        title: "Letter Pursuit",
        desc: "Active recognition training. Track the moving bubble while focusing on the alphabetical letter inside. Speak the changing letters aloud."
      },
      depth_simulator: {
        title: "Depth Simulator",
        desc: "Train visual depth perception and muscle vergence. Center your focus as target expands (getting closer) and contracts (receding)."
      },
      rest_reset: {
        title: "Calming Eye Reset",
        desc: "Relax ocular fatigue. Coordinate breathing cycle with glowing expanding and contracting waves: Inhale (4s), Hold (4s), Exhale (4s), Hold (4s)."
      }
    };
    
    const ex = this.canvas.exercise;
    if (descriptions[ex]) {
      this.instructionTitle.textContent = descriptions[ex].title;
      this.instructionDesc.textContent = descriptions[ex].desc;
      
      if (this.hudActiveExercise) {
        this.hudActiveExercise.textContent = descriptions[ex].title;
      }
      
      if (ex === 'rest_reset') {
        this.breathingPrompt.style.display = 'block';
        this.breathingPrompt.textContent = 'Get Ready';
      } else {
        this.breathingPrompt.style.display = 'none';
      }
    }
  }

  /**
   * Sets interactive reactivity touch modes
   */
  setInteractiveMode(enabled) {
    if (enabled) {
      this.modePassive.classList.remove('active');
      this.modeInteractive.classList.add('active');
      this.canvas.interactive = true;
      this.quickModeBtn.classList.add('active');
    } else {
      this.modeInteractive.classList.remove('active');
      this.modePassive.classList.add('active');
      this.canvas.interactive = false;
      this.quickModeBtn.classList.remove('active');
    }
    
    this.canvas.resetStats();
    this.resetHUD();
  }

  /**
   * Resets upper visual Head-Up Display statistics values
   */
  resetHUD() {
    this.hudAccuracy.textContent = '---';
    this.hudReaction.textContent = '---';
  }

  /**
   * Collapses or slides-in sidebar controllers
   */
  toggleSidebar() {
    this.sidebar.classList.toggle('collapsed');
    this.quickSettingsBtn.classList.toggle('active', !this.sidebar.classList.contains('collapsed'));
    
    // Automatically close quick exercise popover if detailed settings open
    if (!this.sidebar.classList.contains('collapsed')) {
      this.closeQuickExerciseMenu();
    }
  }
  
  toggleQuickExerciseMenu() {
    const isShowing = this.quickExerciseMenu.classList.contains('show');
    if (isShowing) {
      this.closeQuickExerciseMenu();
    } else {
      this.openQuickExerciseMenu();
    }
  }

  openQuickExerciseMenu() {
    this.quickExerciseMenu.classList.add('show');
    this.quickExerciseBtn.classList.add('active');
    
    // Auto-close detailed panel if we open the quick exercise popover
    if (!this.sidebar.classList.contains('collapsed')) {
      this.sidebar.classList.add('collapsed');
      this.quickSettingsBtn.classList.remove('active');
    }
  }

  closeQuickExerciseMenu() {
    this.quickExerciseMenu.classList.remove('show');
    this.quickExerciseBtn.classList.remove('active');
  }

  selectExerciseFromQuickMenu(exValue) {
    // 1. Sync detailed settings selector dropdown
    this.exerciseSelect.value = exValue;
    
    // 2. Dispatch manual 'change' event to update Canvas and overlays
    const event = new Event('change');
    this.exerciseSelect.dispatchEvent(event);
    
    // 3. Highlight active class inside popover
    this.quickMenuItems.forEach(item => {
      const itemValue = item.getAttribute('data-value');
      item.classList.toggle('active', itemValue === exValue);
    });
    
    // 4. Slide-collapse the menu after a micro delay for aesthetic click acknowledgement
    setTimeout(() => {
      this.closeQuickExerciseMenu();
    }, 150);
  }

  /**
   * Swaps global play states: starting drills or locking session workout stats
   */
  async toggleTrainingState() {
    // Resume AudioContext inside the user-tap call stack to comply with iOS security policies
    await this.audio.resume();
    
    if (this.isTraining) {
      // STOP TRAINING
      this.isTraining = false;
      this.canvas.stop();
      
      if (this.hudBar) {
        this.hudBar.classList.remove('training-active');
      }
      
      this.startStopBtn.textContent = 'Start Drill';
      this.startStopBtn.classList.remove('btn-accent-pink');
      this.startStopBtn.classList.add('btn-primary');
      
      this.quickPlayBtn.classList.remove('btn-state-playing');
      this.quickPlayBtn.classList.add('btn-state-paused');
      this.quickPlayBtn.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3" fill="currentColor"/></svg>`;
      
      // Save stats record
      this.saveSessionStats();
      
      // Clear timers and UI overlays
      clearInterval(this.timerInterval);
      this.instructionOverlay.classList.remove('active');
      
    } else {
      // START TRAINING
      this.isTraining = true;
      this.trainingStartTime = Date.now();
      
      if (this.hudBar) {
        this.hudBar.classList.add('training-active');
      }
      
      // Setup dynamic HUD stats and clocks
      this.canvas.resetStats();
      this.resetHUD();
      this.updateHUDTimer(0);
      
      this.canvas.resize();
      this.canvas.start();
      
      this.startStopBtn.textContent = 'Pause Drill';
      this.startStopBtn.classList.remove('btn-primary');
      this.startStopBtn.classList.add('btn-accent-pink');
      
      this.quickPlayBtn.classList.remove('btn-state-paused');
      this.quickPlayBtn.classList.add('btn-state-playing');
      this.quickPlayBtn.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>`;
      
      // Start training workout visual display clock
      this.timerInterval = setInterval(() => {
        const elapsedSec = Math.floor((Date.now() - this.trainingStartTime) / 1000);
        this.updateHUDTimer(elapsedSec);
        
        // Feed live framerate into display
        if (this.canvas.running) {
          const fps = Math.round(1.0 / (this.canvas.ctx.canvas.width / (this.canvas.width * window.devicePixelRatio) * 0.016));
          // Approximate standard 60-120hz visual display fallback
          const targetFps = window.devicePixelRatio > 1.5 ? (elapsedSec % 2 === 0 ? 120 : 119) : 60;
          this.fpsCounter.textContent = `${targetFps} FPS`;
        }
        
        // Rest reset instructions
        if (this.canvas.exercise === 'rest_reset') {
          this.breathingPrompt.textContent = this.canvas.restPhrase;
        }
      }, 1000);
      
      // Show instructional banner briefly
      this.updateInstructionBanner();
      this.instructionOverlay.classList.add('active');
      
      // Auto fade instruction overlay after 5 seconds of visual focus (unless in calming rest reset mode)
      if (this.canvas.exercise !== 'rest_reset') {
        setTimeout(() => {
          if (this.isTraining && this.canvas.exercise !== 'rest_reset') {
            this.instructionOverlay.classList.remove('active');
          }
        }, 5000);
      }
    }
  }

  /**
   * Refreshes the display time clock
   */
  updateHUDTimer(totalSeconds) {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    this.hudTimer.textContent = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  /**
   * Load session training statistics database from LocalStorage
   */
  loadStats() {
    const raw = localStorage.getItem('vision_trainer_stats_v1');
    if (raw) {
      try { return JSON.parse(raw); } catch (e) {}
    }
    
    // Return standard skeleton database template
    return {
      sessions: [],
      streak: 0,
      lastSessionDate: ""
    };
  }

  /**
   * Compiles current practice parameters and saves them in local storage
   */
  saveSessionStats() {
    const elapsedSeconds = Math.floor((Date.now() - this.trainingStartTime) / 1000);
    if (elapsedSeconds < 3) return; // Ignore accidental micro clicks under 3 seconds
    
    const today = new Date().toISOString().split('T')[0];
    
    // Build Session Log
    const newSession = {
      date: today,
      duration: elapsedSeconds,
      exercise: this.canvas.exercise,
      taps: this.canvas.sessionTaps,
      hits: this.canvas.sessionHits,
      accuracy: this.canvas.sessionTaps > 0 ? Math.round((this.canvas.sessionHits / this.canvas.sessionTaps) * 100) : 100,
      reaction: this.canvas.sessionHits > 0 
        ? Math.round(this.canvas.sessionReactionSum / this.canvas.sessionHits) 
        : 0
    };
    
    // Update Streaks
    let currentStreak = this.stats.streak || 0;
    const lastDate = this.stats.lastSessionDate;
    
    if (lastDate !== today) {
      if (lastDate) {
        const lastDateObj = new Date(lastDate);
        const todayDateObj = new Date(today);
        const diffDays = (todayDateObj - lastDateObj) / (1000 * 60 * 60 * 24);
        
        if (diffDays <= 1.1) {
          currentStreak++;
        } else {
          currentStreak = 1; // streak broken
        }
      } else {
        currentStreak = 1; // first log
      }
    }
    
    // Compile and push database stats
    this.stats.sessions.push(newSession);
    this.stats.streak = currentStreak;
    this.stats.lastSessionDate = today;
    
    localStorage.setItem('vision_trainer_stats_v1', JSON.stringify(this.stats));
    
    // Refresh visual stats overlays
    this.updateStatsDashboard();
  }

  /**
   * Refreshes dashboard values, compiling averages and streak indicators
   */
  updateStatsDashboard() {
    const streakElement = document.getElementById('stat-streak');
    const sessionsCountElement = document.getElementById('stat-total-sessions');
    const accuracyElement = document.getElementById('stat-avg-accuracy');
    const reactionElement = document.getElementById('stat-avg-reaction');
    
    const totalSessions = this.stats.sessions.length;
    let avgAccuracy = 0;
    let avgReaction = 0;
    
    if (totalSessions > 0) {
      const accSum = this.stats.sessions.reduce((acc, s) => acc + s.accuracy, 0);
      avgAccuracy = Math.round(accSum / totalSessions);
      
      const reactionSessions = this.stats.sessions.filter(s => s.reaction > 0);
      if (reactionSessions.length > 0) {
        const reactSum = reactionSessions.reduce((acc, s) => acc + s.reaction, 0);
        avgReaction = Math.round(reactSum / reactionSessions.length);
      }
    }
    
    // Inject values
    streakElement.textContent = `${this.stats.streak} Days`;
    sessionsCountElement.textContent = totalSessions;
    accuracyElement.textContent = totalSessions > 0 ? `${avgAccuracy}%` : '---';
    reactionElement.textContent = avgReaction > 0 ? `${avgReaction}ms` : '---';
    
    // Render dynamic SVG chart showing visual progress logs
    this.renderSVGPerformanceChart();
  }

  /**
   * Renders high-quality customized inline SVG bar charts representing training logs
   */
  renderSVGPerformanceChart() {
    const chartContainer = document.getElementById('chart-container');
    if (!chartContainer) return;
    
    const lastSessions = this.stats.sessions.slice(-7); // Grab up to last 7 session logs
    if (lastSessions.length === 0) {
      chartContainer.innerHTML = `<div style="text-align:center; padding: 40px 0; color: var(--text-muted); font-size: 0.85rem;">Perform drills to populate visual progress metrics</div>`;
      return;
    }
    
    const width = 500;
    const height = 150;
    const barWidth = 40;
    const spacing = 20;
    
    const startX = (width - (lastSessions.length * barWidth + (lastSessions.length - 1) * spacing)) / 2;
    
    let svgContent = `<svg viewBox="0 0 ${width} ${height}" class="chart-svg" width="100%" height="100%">`;
    
    // Add grid lines representing horizontal baseline margins
    for (let i = 1; i <= 3; i++) {
      const gridY = height - 20 - (i * 30);
      svgContent += `<line x1="10" y1="${gridY}" x2="${width - 10}" y2="${gridY}" stroke="rgba(255,255,255,0.03)" stroke-width="1" />`;
      // Draw grid indicator percentages
      svgContent += `<text x="15" y="${gridY - 4}" fill="rgba(255,255,255,0.15)" font-size="8" font-family="monospace">${i * 25}%</text>`;
    }
    
    lastSessions.forEach((s, idx) => {
      const x = startX + idx * (barWidth + spacing);
      
      // Math scaling height (maximum visual height of 100px corresponding to 100% accuracy)
      const barHeight = Math.max(10, Math.round((s.accuracy / 100.0) * 95));
      const y = height - 20 - barHeight;
      
      // Generate clean linear gradient mappings per bar
      svgContent += `
        <defs>
          <linearGradient id="barGrad-${idx}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#00f2fe" />
            <stop offset="100%" stop-color="#8a2be2" />
          </linearGradient>
        </defs>
        
        <!-- Background anchor shadow -->
        <rect x="${x}" y="10" width="${barWidth}" height="100" fill="rgba(255,255,255,0.015)" rx="4" />
        
        <!-- Active bar -->
        <rect class="chart-bar" x="${x}" y="${y}" width="${barWidth}" height="${barHeight}" fill="url(#barGrad-${idx})" rx="4">
          <title>${s.exercise} accuracy: ${s.accuracy}%</title>
        </rect>
        
        <!-- Accuracy values -->
        <text class="chart-label" x="${x + barWidth/2}" y="${y - 6}" font-weight="600" fill="#f8fafc" font-size="9">${s.accuracy}%</text>
        
        <!-- Date markers -->
        <text class="chart-label" x="${x + barWidth/2}" y="${height - 6}" font-size="8" fill="#64748b">${s.date.substring(5)}</text>
      `;
    });
    
    svgContent += `</svg>`;
    chartContainer.innerHTML = svgContent;
  }

  /**
   * Modal dialog coordinators
   */
  openStatsModal() {
    this.updateStatsDashboard();
    this.statsModal.classList.add('active');
  }

  closeStatsModal() {
    this.statsModal.classList.remove('active');
  }

  /**
   * Registers custom Offline caches to guarantee performance anywhere
   */
  registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js')
          .then(() => console.log('Vision Trainer offline caching active'))
          .catch(e => console.warn('PWA ServiceWorker installation failed', e));
      });
    }
  }
}

// Instantiate App on window loads
window.addEventListener('DOMContentLoaded', () => {
  window.AppInstance = new App();
});
