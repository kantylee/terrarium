// Three.js 3D 微光活餌昆蟲罐舞台（雨林毒液綠＋賽博流光光環＋UnrealBloom）

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { BUG_TYPES, JAR_CONFIG } from '../shared/config.js';
import { translateText } from '../shared/i18n.js';

export class BugJarScene {
  constructor(container) {
    this.container = container;
    this.currentBug = BUG_TYPES.dubia;
    this.labelStatus = '連線中…';
    this.labelSub = '歪斜手機把活餌倒進箱裡';

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x040a08);
    this.scene.fog = new THREE.FogExp2(0x040a08, 0.085);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 60);
    this.camera.position.set(0, 0.35, 5.4);
    this.camera.lookAt(0, -0.05, 0);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(300, 300), 0.72, 0.55, 0.25));
    this.composer.addPass(new OutputPass());

    this.scene.add(new THREE.AmbientLight(0x52a878, 0.9));
    const keyLight = new THREE.DirectionalLight(0xb8ffe0, 2.0);
    keyLight.position.set(3, 5, 4);
    this.scene.add(keyLight);

    this.rimLight = new THREE.PointLight(0xffd15c, 4.0, 12);
    this.rimLight.position.set(-2.4, 1.5, 2.2);
    this.scene.add(this.rimLight);

    const underLight = new THREE.PointLight(0x4dff9e, 3.0, 8);
    underLight.position.set(0, -1.7, 0.8);
    this.scene.add(underLight);

    this._buildStage();
    this.jarGroup = new THREE.Group();
    this.jarGroup.position.set(0, 0.05, 0);
    this.scene.add(this.jarGroup);

    this._buildJarMesh();
    this._buildLabel();
    this._buildBugInstances();

    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('i18n:change', () => this.redrawLabel());
  }

  _buildStage() {
    const grid = new THREE.GridHelper(24, 28, 0x4dff9e, 0x0b2a1c);
    grid.position.y = -1.68;
    grid.material.transparent = true;
    grid.material.opacity = 0.45;
    this.scene.add(grid);

    this.baseGroup = new THREE.Group();
    this.baseGroup.position.set(0, -1.55, 0);
    this.scene.add(this.baseGroup);

    const r1 = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.018, 12, 64), new THREE.MeshBasicMaterial({ color: 0x6bff9e }));
    r1.rotation.x = Math.PI / 2;
    this.baseGroup.add(r1);

    const r2 = new THREE.Mesh(
      new THREE.TorusGeometry(1.48, 0.01, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0x168049, transparent: true, opacity: 0.7 })
    );
    r2.rotation.x = Math.PI / 2;
    this.baseGroup.add(r2);
  }

  _buildJarMesh() {
    const profile = [
      new THREE.Vector2(0.0, -1.16),
      new THREE.Vector2(0.68, -1.16),
      new THREE.Vector2(0.82, -1.06),
      new THREE.Vector2(0.84, 0.54),
      new THREE.Vector2(0.76, 0.68),
      new THREE.Vector2(0.50, 0.88),
      new THREE.Vector2(0.49, 1.12),
      new THREE.Vector2(0.54, 1.14),
      new THREE.Vector2(0.54, 1.18),
      new THREE.Vector2(0.46, 1.18),
    ];

    const glassGeo = new THREE.LatheGeometry(profile, 44);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xc8ffe8,
      metalness: 0.05,
      roughness: 0.08,
      transmission: 0.78,
      thickness: 0.35,
      transparent: true,
      opacity: 0.42,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const glassMesh = new THREE.Mesh(glassGeo, glassMat);
    glassMesh.renderOrder = 3;
    this.jarGroup.add(glassMesh);

    this.glowRingMat = new THREE.MeshBasicMaterial({ color: this.currentBug.hex });
    for (const [r, y, tube] of [[0.51, 0.96, 0.022], [0.85, 0.54, 0.015], [0.82, -1.07, 0.022]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 12, 48), this.glowRingMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      this.jarGroup.add(ring);
    }

    this.lidPivot = new THREE.Group();
    this.lidPivot.position.set(-0.50, 1.19, 0);
    this.jarGroup.add(this.lidPivot);

    const lidCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.53, 0.55, 0.13, 36),
      new THREE.MeshStandardMaterial({ color: 0x0e2218, metalness: 0.65, roughness: 0.25 })
    );
    lidCap.position.set(0.50, 0.06, 0);
    this.lidPivot.add(lidCap);

    const lidRim = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.018, 10, 40), this.glowRingMat);
    lidRim.rotation.x = Math.PI / 2;
    lidRim.position.set(0.50, 0.12, 0);
    this.lidPivot.add(lidRim);
  }

  _buildLabel() {
    this.labelCanvas = document.createElement('canvas');
    this.labelCanvas.width = 512;
    this.labelCanvas.height = 256;
    this.labelTex = new THREE.CanvasTexture(this.labelCanvas);
    this.labelTex.colorSpace = THREE.SRGBColorSpace;

    const geo = new THREE.CylinderGeometry(0.858, 0.858, 0.82, 32, 1, true, -0.78, 1.56);
    const labelMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      map: this.labelTex,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    }));
    labelMesh.position.y = -0.15;
    labelMesh.renderOrder = 4;
    this.jarGroup.add(labelMesh);
    this.redrawLabel();
  }

  redrawLabel() {
    const c = this.labelCanvas.getContext('2d');
    const w = this.labelCanvas.width;
    const h = this.labelCanvas.height;
    c.clearRect(0, 0, w, h);

    const accent = this.currentBug.core;
    c.fillStyle = 'rgba(4, 16, 12, 0.66)';
    c.strokeStyle = accent;
    c.lineWidth = 4;
    c.beginPath();
    c.roundRect(20, 20, w - 40, h - 40, 22);
    c.fill();
    c.stroke();

    c.fillStyle = accent;
    c.font = '700 64px "PingFang TC", "Noto Sans TC", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.shadowColor = accent;
    c.shadowBlur = 16;
    c.fillText(translateText(this.currentBug.shortName), w / 2, 92);

    c.shadowBlur = 8;
    c.fillStyle = '#e0ffef';
    c.font = '600 26px "PingFang TC", "Noto Sans TC", sans-serif';
    c.fillText(translateText(this.labelStatus), w / 2, 162);

    c.shadowBlur = 0;
    c.fillStyle = 'rgba(186, 250, 218, 0.85)';
    c.font = '500 22px "PingFang TC", "Noto Sans TC", sans-serif';
    c.fillText(translateText(this.labelSub), w / 2, 204);

    this.labelTex.needsUpdate = true;
  }

  setBugType(bug) {
    this.currentBug = bug;
    this.glowRingMat.color.setHex(bug.hex);
    this.bugMat.color.setHex(bug.hex);
    this.bugMat.emissive.setHex(bug.emissive);
    this.rimLight.color.setHex(bug.hex);
    this.redrawLabel();
  }

  setLabelInfo(status, sub) {
    let changed = false;
    if (status != null && status !== this.labelStatus) { this.labelStatus = status; changed = true; }
    if (sub != null && sub !== this.labelSub) { this.labelSub = sub; changed = true; }
    if (changed) this.redrawLabel();
  }

  _buildBugInstances() {
    const maxCount = JAR_CONFIG.particleCount + 64;
    const geo = new THREE.OctahedronGeometry(1, 0);
    this.bugMat = new THREE.MeshStandardMaterial({
      color: this.currentBug.hex,
      emissive: this.currentBug.emissive,
      emissiveIntensity: 1.4,
      roughness: 0.25,
      metalness: 0.1,
    });
    this.bugMesh = new THREE.InstancedMesh(geo, this.bugMat, maxCount);
    this.bugMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bugMesh.renderOrder = 2;
    this.jarGroup.add(this.bugMesh);
    this._dummy = new THREE.Object3D();
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.position.z = w < h ? 5.9 : 4.9;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  }

  render(physics, tiltDeg, timeSec) {
    this.jarGroup.rotation.z = -(tiltDeg * Math.PI) / 180;
    this.jarGroup.position.y = 0.06 + Math.sin(timeSec * 1.8) * 0.035;

    const side = tiltDeg >= 0 ? -1 : 1;
    this.lidPivot.position.x = side * 0.50;
    for (const ch of this.lidPivot.children) ch.position.x = -side * 0.50;
    this.lidPivot.rotation.z = -side * physics.lidAngle;

    if (this.currentBug.id === 'rad_beetle') {
      const hue = (timeSec * 0.22) % 1;
      this.glowRingMat.color.setHSL(hue, 1.0, 0.62);
      this.bugMat.color.setHSL(hue, 1.0, 0.65);
      this.bugMat.emissive.setHSL((hue + 0.12) % 1, 1.0, 0.5);
      this.rimLight.color.setHSL(hue, 1.0, 0.6);
    }

    this.baseGroup.rotation.y = timeSec * (this.currentBug.isGene ? 0.75 : 0.35);

    let idx = 0;
    const dummy = this._dummy;
    const maxCount = this.bugMesh.count;

    for (const p of physics.particles) {
      if (idx >= maxCount) break;
      dummy.position.set(p.x, p.y, p.z * 0.72);
      dummy.scale.set(p.r * 1.25, p.r * 0.85, p.r * 0.85);
      dummy.rotation.set(timeSec * 2 + p.x * 5, p.y * 5, p.vx);
      dummy.updateMatrix();
      this.bugMesh.setMatrixAt(idx++, dummy.matrix);
    }
    for (const f of physics.falling) {
      if (idx >= maxCount) break;
      const fade = Math.max(0.01, 1 - f.age / f.maxAge);
      dummy.position.set(f.x, f.y, f.z);
      dummy.scale.setScalar(f.r * fade);
      dummy.updateMatrix();
      this.bugMesh.setMatrixAt(idx++, dummy.matrix);
    }

    this.bugMesh.count = idx;
    this.bugMesh.instanceMatrix.needsUpdate = true;
    this.composer.render();
  }
}
