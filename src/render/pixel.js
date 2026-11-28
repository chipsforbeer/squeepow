import * as THREE from 'three';

// Renders the 3D scene into a tiny render target, then upscales it with a
// post pass that adds depth outlines, ordered dithering, a limited palette,
// microscope vignette and pain tint. That is the whole "3D 8-bit" trick.
export class PixelRenderer {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.pixel = 4;
    this.rt = new THREE.WebGLRenderTarget(4, 4, {
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
      depthTexture: new THREE.DepthTexture(4, 4), depthBuffer: true,
    });
    this.uniforms = {
      tColor: { value: this.rt.texture },
      tDepth: { value: this.rt.depthTexture },
      res: { value: new THREE.Vector2(4, 4) },
      near: { value: 0.1 }, far: { value: 100 },
      ortho: { value: 0 },
      micro: { value: 0 },
      pain: { value: 0 },
      flash: { value: 0 },
      time: { value: 0 },
      levels: { value: 9 },
      aspect: { value: 1 },
    };
    this.post = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        depthTest: false, depthWrite: false,
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
        fragmentShader: /* glsl */`
          precision highp float;
          uniform sampler2D tColor; uniform sampler2D tDepth;
          uniform vec2 res; uniform float near, far, ortho, micro, pain, flash, time, levels, aspect;
          varying vec2 vUv;
          float lin(float d){
            if (ortho > 0.5) return near + d * (far - near);
            float z = d * 2.0 - 1.0;
            return (2.0 * near * far) / (far + near - z * (far - near));
          }
          float D(vec2 p){ return lin(texture2D(tDepth, p / res).x); }
          float bayer(vec2 p){
            vec2 q = mod(p, 4.0);
            int x = int(q.x), y = int(q.y);
            int i = x + y * 4;
            float m[16];
            m[0]=0.;m[1]=8.;m[2]=2.;m[3]=10.;m[4]=12.;m[5]=4.;m[6]=14.;m[7]=6.;
            m[8]=3.;m[9]=11.;m[10]=1.;m[11]=9.;m[12]=15.;m[13]=7.;m[14]=13.;m[15]=5.;
            float v = 0.0;
            for (int k=0;k<16;k++){ if(k==i) v = m[k]; }
            return v / 16.0;
          }
          vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
          void main(){
            vec2 px = floor(vUv * res) + 0.5;
            vec3 c = texture2D(tColor, px / res).rgb;
            c = toSRGB(clamp(c, 0.0, 1.0));
            float d = D(px);
            float dx = max(abs(D(px + vec2(1.,0.)) - d), abs(D(px - vec2(1.,0.)) - d));
            float dy = max(abs(D(px + vec2(0.,1.)) - d), abs(D(px - vec2(0.,1.)) - d));
            float edge = step(0.035 * d + 0.02, max(dx, dy));
            // only outline the near side of an edge
            float nearer = step(D(px + vec2(1.,0.)) + D(px - vec2(1.,0.)) + D(px + vec2(0.,1.)) + D(px - vec2(0.,1.)), 4.0 * d + 0.0001);
            c = mix(c, c * vec3(0.32, 0.18, 0.28), edge * (1.0 - nearer * 0.0));
            // pain: red pulse at edges
            vec2 cuv = vUv - 0.5; cuv.x *= aspect; cuv /= min(aspect, 1.0);
            float r = length(cuv);
            c = mix(c, vec3(0.85, 0.05, 0.12), clamp(pain * (r * 1.6) * (0.75 + 0.25 * sin(time * 9.0)), 0.0, 0.75));
            c += flash;
            // ordered dither + posterize
            float b = bayer(px) - 0.5;
            float L = levels - 1.0;
            c = floor(c * L + 0.5 + b * 0.75) / L;
            // microscope: circular lens + ring
            if (micro > 0.5) {
              float R = 0.47;
              float ring = smoothstep(R, R + 0.004, r);
              float inner = smoothstep(R - 0.05, R, r);
              c *= 1.0 - inner * 0.45;
              c = mix(c, vec3(0.02, 0.02, 0.04), ring);
              float ch = step(abs(cuv.x), 0.0015 * aspect) + step(abs(cuv.y), 0.0015);
              c = mix(c, vec3(0.1, 0.9, 0.6), ch * 0.25 * (1.0 - ring));
            } else {
              c *= 1.0 - smoothstep(0.55, 1.1, r) * 0.6;
            }
            gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
          }`,
      })
    );
    this.postScene = new THREE.Scene();
    this.postScene.add(this.post);
    this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  setSize(w, h, chunky = true) {
    this.renderer.setSize(w, h, false);
    const target = chunky ? (h < 500 ? 170 : 230) : (h < 500 ? 260 : 360);
    const scale = Math.max(1, h / target);
    const lw = Math.max(32, Math.round(w / scale)), lh = Math.max(32, Math.round(h / scale));
    this.rt.setSize(lw, lh);
    this.uniforms.res.value.set(lw, lh);
    this.uniforms.aspect.value = w / h;
  }

  render(scene, camera, t) {
    const u = this.uniforms;
    u.near.value = camera.near; u.far.value = camera.far;
    u.ortho.value = camera.isOrthographicCamera ? 1 : 0;
    u.time.value = t;
    this.renderer.setRenderTarget(this.rt);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCam);
  }
}
