"use strict";
// The fast path renders the visible Earth rows in parallel. It is optional.
// Keep only one drawing surface across the flight and training workspaces.
const PlanetGL = (() => {
  const vertex = `#version 300 es
void main(){
  vec2 xy=vec2(float((gl_VertexID << 1)&2),float(gl_VertexID&2));
  gl_Position=vec4(xy*2.0-1.0,0,1);
}`;
  const fragment = `#version 300 es
precision highp float;
uniform sampler2D weather,landMask;
uniform vec4 view,orbit,shade;
uniform vec2 frame;
out vec4 color;
float sat(float x){return clamp(x,0.,1.);}
void main(){
  float w=view.x,h=view.y,f=view.z,pitch=view.w;
  vec2 px=vec2(gl_FragCoord.x,h-gl_FragCoord.y);
  vec2 uv=(px-.5*view.xy)/f;
  float ratio=frame.x, shell=1.-ratio*ratio;
  float dp=sin(pitch), cp=cos(pitch);
  float down=dp+uv.y*cp, across=cp-uv.y*dp;
  float disc=down*down-(1.+dot(uv,uv))*shell;
  if(disc<0.||down<=0.){color=vec4(0.);return;}
  float q=shell/(down+sqrt(disc));
  vec3 pt=vec3(1.-q*down,q*(uv.x*cos(.32)+across*sin(.32)),q*(across*cos(.32)-uv.x*sin(.32)))/ratio;
  float u=orbit.x,i=orbit.y,node=orbit.z,t=orbit.w;
  vec2 ab=mat2(cos(u),sin(u),-sin(u),cos(u))*pt.xy;
  float lon=node+atan(ab.y*cos(i)-pt.z*sin(i),ab.x);
  float lat=asin(clamp(ab.y*sin(i)+pt.z*cos(i),-1.,1.));
  vec2 geography=vec2(.5+lon/6.283185307,.5-lat/3.141592654);
  float land=texture(landMask,geography).r;
  vec2 texel=vec2((atan(pt.y,pt.x)+u)*3520.+node*280.,asin(pt.z)*3520.);
  vec2 ground=mat2(1.,-.13,.19,1.)*texel/1024.;
  vec2 wind=(texel+vec2(.068,.019)*t)/1024.;
  float cloud=texture(weather,wind).r*frame.y;
  float shadow=texture(weather,wind-vec2(4.,3.)/1024.).r*frame.y;
  vec2 detail=texture(weather,ground).gb;
  float a=cp*cp-shell,b=dp*cp,d=dp*dp-(1.+uv.x*uv.x)*shell;
  float rim=(-b+sqrt(max(0.,b*b-a*d)))/a;
  float e=sat((uv.y-rim)*f/h),fog=1./(1.+21.*e),haze=fog*fog;
  float longitude=px.x/w,dx=longitude-shade.z,glint=1./(1.+dx*dx*65.+e*7.);
  float latitude=abs(lat)*488.924;
  float dry=sat(1.-abs(latitude-215.)/116.)*land,ice=sat((latitude-540.)*.012);
  float relief=land*(.45+detail.x*.97),reflection=glint*(1.-land);
  float cover=sat(cloud+ice*.94),light=(.61+longitude*.26+glint*.24)*(1.-shadow*.4);
  vec3 surface=vec3(3.,34.,74.)+relief*vec3(58.,48.,-25.)+dry*vec3(46.,11.,0.)+reflection*vec3(54.,80.,87.);
  surface+=land*(1.-land)*vec3(0.,44.,32.);
  surface=surface*(1.-cover)*light+cover*(166.+48.*cloud+glint*32.)*vec3(1.,1.045,1.105);
  float day=shade.x,amber=shade.y,blue=day*(1.-.53*amber);
  float dusk=amber*sat(.08+glint*1.35+fog*.48);
  float cities=(1.-day)*(1.-cover)*land*detail.y*sat((detail.x-.44)*6.);
  vec3 daylight=surface*(1.-vec3(.64,.61,.66)*fog)+fog*vec3(37.,80.,125.)+haze*vec3(93.,98.,79.);
  vec3 night=vec3(3.,13.,34.)+cloud*vec3(26.,39.,55.)+fog*vec3(21.,44.,87.);
  vec3 rgb=mix(night,daylight,vec3(day,day,blue))+dusk*vec3(46.+fog*78.,22.,0.)+cities*vec3(255.,164.,72.);
  color=vec4(rgb/255.,1.);
}`;
  let fast,
    unavailable = false;
  function init(atlas) {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", {
      failIfMajorPerformanceCaveat: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) return null;
    const program = gl.createProgram();
    for (const [code, type] of [
      [vertex, gl.VERTEX_SHADER],
      [fragment, gl.FRAGMENT_SHADER],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const location = (name) => gl.getUniformLocation(program, name);
    const { mask, clouds, terrain, cities } = atlas();
    const tex = new Uint8Array(clouds.length * 4);
    for (let j = 0; j < clouds.length; j++) {
      tex[j * 4] = clouds[j];
      tex[j * 4 + 1] = terrain[j];
      tex[j * 4 + 2] = cities[j];
      tex[j * 4 + 3] = 255;
    }
    for (const [unit, name, w, h, pixels] of [
      [0, "landMask", 3072, 1536, mask],
      [1, "weather", 1024, 1024, tex],
    ]) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        unit ? gl.RGBA8 : gl.R8,
        w,
        h,
        0,
        unit ? gl.RGBA : gl.RED,
        gl.UNSIGNED_BYTE,
        pixels,
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, unit ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.uniform1i(location(name), unit);
    }
    if (gl.getError() !== gl.NO_ERROR) throw Error("Earth textures unavailable");
    const view = location("view"),
      orbit = location("orbit"),
      shade = location("shade"),
      frame = location("frame");
    return (proj, orb, pal, cloudy) => {
      if (gl.isContextLost()) return null;
      const { w, h, first, pitch, ratio, f } = proj;
      if (canvas.width !== w || canvas.height !== h - first) {
        canvas.width = w;
        canvas.height = h - first;
        gl.viewport(0, 0, w, h - first);
      }
      gl.uniform4f(view, w, h, f, pitch);
      gl.uniform4f(orbit, orb.u, orb.i, orb.node, orb.time);
      gl.uniform4f(shade, pal.day, pal.amber, 0.73 + 0.09 * Math.sin(orb.phase * 2.4), 0);
      gl.uniform2f(frame, ratio, cloudy ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return gl.isContextLost() ? null : canvas;
    };
  }
  function renderer(atlas) {
    if (unavailable) return null;
    if (!fast) {
      try {
        fast = init(atlas);
      } catch (err) {
        console.warn("Falling back to Canvas 2D", err.message);
        fast = null;
      }
      if (!fast) unavailable = true;
    }
    return fast;
  }
  return { renderer };
})();
