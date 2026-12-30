/**
 * Material- und Farbpaletten nach Seltenheit, Set und Darstellungsmodus ("fest" / "hologramm").
 */

export const RARITY_PALETTES = Object.freeze({
    gewöhnlich: {
        primary: 0x9aa5b4,
        secondary: 0x6b7688,
        dark: 0x3b4454,
        accent: 0xd98a4a,
        glow: 0x94a3b8,
        blade: 0xe2e8f0,
        metalness: 0.45,
        roughness: 0.48,
    },
    selten: {
        primary: 0x5684bd,
        secondary: 0x3b5c8a,
        dark: 0x263854,
        accent: 0x60a5fa,
        glow: 0x38bdf8,
        blade: 0xe0f2fe,
        metalness: 0.52,
        roughness: 0.36,
    },
    super_selten: {
        primary: 0x8458b8,
        secondary: 0x583a82,
        dark: 0x32224d,
        accent: 0xc084fc,
        glow: 0xb56cff,
        blade: 0xf3e8ff,
        metalness: 0.55,
        roughness: 0.32,
    },
    episch: {
        primary: 0x9c7438,
        secondary: 0x634b28,
        dark: 0x382d20,
        accent: 0xfbbf24,
        glow: 0xf59e0b,
        blade: 0xfef3c7,
        metalness: 0.58,
        roughness: 0.28,
    },
    legendär: {
        primary: 0xb0283a,
        secondary: 0x691c28,
        dark: 0x38131a,
        accent: 0xfbbf24,
        glow: 0xff4757,
        blade: 0xffe4e6,
        metalness: 0.60,
        roughness: 0.24,
    },
});

export const SET_PALETTES = Object.freeze({
    'Waffen des Blutsaugers': {
        primary: 0x6b2236,
        secondary: 0x441828,
        dark: 0x28101a,
        accent: 0xef4444,
        glow: 0xff2a44,
        blade: 0xf1f5f9,
        metalness: 0.55,
        roughness: 0.28,
    },
});

export function getPaletteForPart(part) {
    if (part?.setName && SET_PALETTES[part.setName]) {
        return SET_PALETTES[part.setName];
    }
    return RARITY_PALETTES[part?.rarity] || RARITY_PALETTES.gewöhnlich;
}

const HOLO_VERTEX_SHADER = `
varying vec3 vNormal;
varying vec3 vViewPos;
varying vec3 vWorldPos;

void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vec4 mvPos = viewMatrix * worldPos;
    vViewPos = -mvPos.xyz;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
}
`;

const HOLO_FRAGMENT_SHADER = `
uniform vec3 uColor;
uniform vec3 uRimColor;
uniform float uTime;
uniform float uOpacity;
uniform float uFlicker;
uniform float uScanStrength;

varying vec3 vNormal;
varying vec3 vViewPos;
varying vec3 vWorldPos;

void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPos);
    float fresnel = pow(1.0 - abs(dot(normal, viewDir)), 2.0);

    // Sanfte Scanlinien (bei kleinen Karten per uScanStrength ausgeblendet gegen Aliasing)
    float scanWave = 0.5 + 0.5 * sin(vWorldPos.y * 18.0 - uTime * 1.4);
    float scan = 1.0 - uScanStrength * 0.14 * (1.0 - scanWave);
    float sweep = smoothstep(0.75, 1.0, sin(vWorldPos.y * 2.8 - uTime * 0.8));

    vec3 col = mix(uColor, uRimColor, fresnel * 0.75 + sweep * 0.22);
    float alpha = clamp((uOpacity + fresnel * 0.26 + sweep * 0.08) * scan * uFlicker, 0.06, 0.72);
    gl_FragColor = vec4(col, alpha);
}
`;

/**
 * Erzeugt die Material-Sammlung für ein Bauteil in "fest" und "hologramm".
 */
export function createMaterialSet(THREE, part) {
    const pal = getPaletteForPart(part);

    const solid = {
        primary: new THREE.MeshStandardMaterial({
            color: pal.primary,
            metalness: pal.metalness,
            roughness: pal.roughness,
        }),
        secondary: new THREE.MeshStandardMaterial({
            color: pal.secondary,
            metalness: Math.max(0.4, pal.metalness - 0.1),
            roughness: Math.min(0.75, pal.roughness + 0.14),
        }),
        dark: new THREE.MeshStandardMaterial({
            color: pal.dark,
            metalness: 0.55,
            roughness: 0.65,
        }),
        accent: new THREE.MeshStandardMaterial({
            color: pal.accent,
            metalness: 0.75,
            roughness: 0.28,
            emissive: pal.accent,
            emissiveIntensity: 0.15,
        }),
        glow: new THREE.MeshStandardMaterial({
            color: pal.glow,
            emissive: pal.glow,
            emissiveIntensity: 1.15,
            metalness: 0.15,
            roughness: 0.15,
        }),
        blade: new THREE.MeshStandardMaterial({
            color: pal.blade,
            metalness: 0.55,
            roughness: 0.2,
            emissive: 0x475569,
            emissiveIntensity: 0.22,
        }),
        hazard: new THREE.MeshStandardMaterial({
            color: 0xeab308,
            metalness: 0.45,
            roughness: 0.42,
        }),
        glass: new THREE.MeshStandardMaterial({
            color: pal.glow,
            emissive: pal.glow,
            emissiveIntensity: 0.45,
            metalness: 0.1,
            roughness: 0.1,
            transparent: true,
            opacity: 0.45,
        }),
        black: new THREE.MeshStandardMaterial({
            color: 0x050508,
            metalness: 0.9,
            roughness: 0.08,
        }),
    };

    const holoUniforms = {
        uColor: { value: new THREE.Color(0x06b6d4) },
        uRimColor: { value: new THREE.Color(0x67e8f9) },
        uTime: { value: 0 },
        uOpacity: { value: 0.18 },
        uFlicker: { value: 1.0 },
        uScanStrength: { value: 1.0 },
    };

    const holoAccentUniforms = {
        uColor: { value: new THREE.Color(0x22d3ee) },
        uRimColor: { value: new THREE.Color(0xa5f3fc) },
        uTime: { value: 0 },
        uOpacity: { value: 0.28 },
        uFlicker: { value: 1.0 },
        uScanStrength: { value: 1.0 },
    };

    // Kommutatives Blending (additives RGB + symmetrisches Alpha):
    // Reihenfolge transparenter Flächen hat keinen Einfluss -> keine Sortier-Sprünge beim Drehen.
    const holoBlend = {
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.SrcAlphaFactor,
        blendDst: THREE.OneFactor,
        blendEquationAlpha: THREE.AddEquation,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    };

    const holoBase = new THREE.ShaderMaterial({
        vertexShader: HOLO_VERTEX_SHADER,
        fragmentShader: HOLO_FRAGMENT_SHADER,
        uniforms: holoUniforms,
        side: THREE.FrontSide,
        ...holoBlend,
    });

    const holoAccent = new THREE.ShaderMaterial({
        vertexShader: HOLO_VERTEX_SHADER,
        fragmentShader: HOLO_FRAGMENT_SHADER,
        uniforms: holoAccentUniforms,
        side: THREE.FrontSide,
        ...holoBlend,
    });

    const holoEdge = new THREE.LineBasicMaterial({
        color: 0x67e8f9,
        opacity: 0.52,
        ...holoBlend,
    });

    return {
        solid,
        holo: {
            base: holoBase,
            accent: holoAccent,
            edge: holoEdge,
        },
        updateHolo(elapsed, animated, pixelSize = 160) {
            const flicker = animated
                ? 0.95 + 0.04 * Math.sin(elapsed * 5.0) + 0.015 * Math.sin(elapsed * 11.0)
                : 1.0;
            const scanStrength = Math.max(0, Math.min(1, (pixelSize - 72) / 72));
            for (const u of [holoUniforms, holoAccentUniforms]) {
                u.uTime.value = animated ? elapsed : 0;
                u.uFlicker.value = flicker;
                u.uScanStrength.value = scanStrength;
            }
            holoEdge.opacity = animated ? 0.50 + 0.05 * Math.sin(elapsed * 4.0) : 0.52;
        },
        dispose() {
            Object.values(solid).forEach((m) => m.dispose());
            holoBase.dispose();
            holoAccent.dispose();
            holoEdge.dispose();
        },
    };
}
