/** Sprays are premultiplied before mip generation. Decode them identically
 * for the live meshes and the atlas bake, including edge-on fade. */
export const spraySample=/* glsl */ `
  float sprayCoverage(float alpha,float edge){
    return smoothstep(.294,.687,alpha)*smoothstep(.06,.245,edge);
  }
  vec3 sprayChannels(vec4 s){
    vec3 rgb=s.rgb/max(.43,s.a);
    return vec3(mix(.053,1.49,pow(rgb.r,2.03)),smoothstep(.22,.78,rgb.g),rgb.b);
  }
`

// Both representations use the same rank with complementary tests.
// Offset adjacent crowns independently so their holes never line up.
export const treePhase=/* glsl */ `
  float treePhase(vec3 root){return fract(dot(root.xz,vec2(.75488,.56984)));}
`
export const treeRank=/* glsl */ `
  float treeRank(float phase){
    return fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uScatterAngle+phase);
  }
`

/** Linear, un-fogged material response. The live sprays and baked views
 * share the cuticle, transmission and seasonal palette. */
export const leafLight=/* glsl */ `
  vec3 shadeLeaf(vec3 tint,float leaf,float age,float value,float ambient,
                 vec3 n,vec3 view,vec3 local,float sun){
    float fres=max(0.,dot(-view,uSun));
    float scattering=.095+fres*fres*fres*fres*.67;
    float cosLight=dot(n,uSun);
    vec3 c=tint*vec3(1.+age*.75,1.-age*.26,1.-age*.37);
    c=mix(vec3(.082,.053,.031),c,leaf)*value;
    vec3 sky=mix(uSky*.246,uSky*.82,n.y*.41+.52)*ambient;
    vec3 front=uSunlight*(.18+.86*max(0.,cosLight));
    vec3 through=uSunlight*vec3(1.,1.08,.47)*scattering*(.49+.46*max(0.,-cosLight))*leaf;
    float lobe=max(0.,dot(n,normalize(view+uSun)));
    float sheen=pow(lobe,24.+uWet*34.)*leaf*sun;
    return c*(sky+(front+through)*sun+local)+uSunlight*sheen*(.021+.042*uWet);
  }
`
