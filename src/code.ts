figma.showUI(__html__, { width: 480, height: 640 });

// ---------- Types ----------

type PropertyType = "fill" | "stroke" | "effect";
type ScanScope = "page" | "selection";

interface ColorInfo {
  nodeId: string;
  nodeName: string;
  property: PropertyType;
  index: number;
  hex: string;
  type: "solid" | "variable" | "style";
  variableId?: string;
  variableName?: string;
  styleId?: string;
  styleName?: string;
}

interface ColorTarget {
  mode: "solid" | "variable" | "style";
  hex?: string;
  variableId?: string;
  styleId?: string;
}

// ---------- Helpers ----------

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) =>
    Math.round(v * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function hexToRgb(hex: string): RGB {
  const h = hex.replace("#", "");
  return {
    r: parseInt(h.substring(0, 2), 16) / 255,
    g: parseInt(h.substring(2, 4), 16) / 255,
    b: parseInt(h.substring(4, 6), 16) / 255,
  };
}

function isSolidPaint(p: Paint): p is SolidPaint {
  return p.type === "SOLID";
}

function hexFromPaint(p: SolidPaint): string {
  return rgbToHex(p.color.r, p.color.g, p.color.b);
}

// ---------- Get target nodes by scope ----------

function getTargetNodes(scope: ScanScope): SceneNode[] {
  if (scope === "selection") {
    const result: SceneNode[] = [];
    function collectAll(node: SceneNode) {
      result.push(node);
      if ("children" in node) {
        for (const child of (node as ChildrenMixin).children) {
          collectAll(child as SceneNode);
        }
      }
    }
    for (const sel of figma.currentPage.selection) {
      collectAll(sel);
    }
    return result;
  }
  return figma.currentPage.findAll() as SceneNode[];
}

// ---------- Scan ----------

async function scanColors(scope: ScanScope): Promise<{
  colors: ColorInfo[];
}> {
  const colors: ColorInfo[] = [];
  const nodes = getTargetNodes(scope);

  for (const node of nodes) {
    if (!("fills" in node) && !("strokes" in node) && !("effects" in node))
      continue;

    const sceneNode = node as SceneNode;

    // --- Fills ---
    if ("fills" in sceneNode) {
      const fills = sceneNode.fills;
      if (fills !== figma.mixed && Array.isArray(fills)) {
        const fillStyleId =
          "fillStyleId" in sceneNode
            ? (sceneNode as any).fillStyleId
            : undefined;
        if (
          fillStyleId &&
          typeof fillStyleId === "string" &&
          fillStyleId.length > 0
        ) {
          const style = figma.getStyleById(fillStyleId) as PaintStyle | null;
          if (style && style.paints.length > 0 && isSolidPaint(style.paints[0])) {
            const hex = hexFromPaint(style.paints[0]);
            colors.push({
              nodeId: sceneNode.id,
              nodeName: sceneNode.name,
              property: "fill",
              index: 0,
              hex,
              type: "style",
              styleId: fillStyleId,
              styleName: style.name,
            });
            continue;
          }
        }

        for (let i = 0; i < fills.length; i++) {
          const fill = fills[i];
          if (!isSolidPaint(fill)) continue;
          const hex = hexFromPaint(fill);

          const boundVars = fill.boundVariables;
          if (boundVars && boundVars.color) {
            const varId = boundVars.color.id;
            try {
              const variable =
                await figma.variables.getVariableByIdAsync(varId);
              if (variable) {
                colors.push({
                  nodeId: sceneNode.id,
                  nodeName: sceneNode.name,
                  property: "fill",
                  index: i,
                  hex,
                  type: "variable",
                  variableId: varId,
                  variableName: variable.name,
                });
                continue;
              }
            } catch (_) {}
          }

          colors.push({
            nodeId: sceneNode.id,
            nodeName: sceneNode.name,
            property: "fill",
            index: i,
            hex,
            type: "solid",
          });
        }
      }
    }

    // --- Strokes ---
    if ("strokes" in sceneNode) {
      const strokes = sceneNode.strokes;
      if (Array.isArray(strokes)) {
        const strokeStyleId =
          "strokeStyleId" in sceneNode
            ? (sceneNode as any).strokeStyleId
            : undefined;
        if (
          strokeStyleId &&
          typeof strokeStyleId === "string" &&
          strokeStyleId.length > 0
        ) {
          const style = figma.getStyleById(strokeStyleId) as PaintStyle | null;
          if (style && style.paints.length > 0 && isSolidPaint(style.paints[0])) {
            const hex = hexFromPaint(style.paints[0]);
            colors.push({
              nodeId: sceneNode.id,
              nodeName: sceneNode.name,
              property: "stroke",
              index: 0,
              hex,
              type: "style",
              styleId: strokeStyleId,
              styleName: style.name,
            });
            continue;
          }
        }

        for (let i = 0; i < strokes.length; i++) {
          const stroke = strokes[i];
          if (!isSolidPaint(stroke)) continue;
          const hex = hexFromPaint(stroke);

          const boundVars = stroke.boundVariables;
          if (boundVars && boundVars.color) {
            const varId = boundVars.color.id;
            try {
              const variable =
                await figma.variables.getVariableByIdAsync(varId);
              if (variable) {
                colors.push({
                  nodeId: sceneNode.id,
                  nodeName: sceneNode.name,
                  property: "stroke",
                  index: i,
                  hex,
                  type: "variable",
                  variableId: varId,
                  variableName: variable.name,
                });
                continue;
              }
            } catch (_) {}
          }

          colors.push({
            nodeId: sceneNode.id,
            nodeName: sceneNode.name,
            property: "stroke",
            index: i,
            hex,
            type: "solid",
          });
        }
      }
    }

    // --- Effects ---
    if ("effects" in sceneNode) {
      const effects = (sceneNode as any).effects as readonly Effect[];
      if (Array.isArray(effects)) {
        for (let i = 0; i < effects.length; i++) {
          const effect = effects[i];
          if (
            (effect.type === "DROP_SHADOW" || effect.type === "INNER_SHADOW") &&
            "color" in effect
          ) {
            const c = (effect as DropShadowEffect).color;
            const hex = rgbToHex(c.r, c.g, c.b);
            colors.push({
              nodeId: sceneNode.id,
              nodeName: sceneNode.name,
              property: "effect",
              index: i,
              hex,
              type: "solid",
            });
          }
        }
      }
    }
  }

  return { colors };
}

// ---------- Get all available variables & styles ----------

async function getAllVariables(): Promise<
  { id: string; name: string; hex: string }[]
> {
  const collections =
    await figma.variables.getLocalVariableCollectionsAsync();
  const results: { id: string; name: string; hex: string }[] = [];

  for (const collection of collections) {
    for (const varId of collection.variableIds) {
      const variable = await figma.variables.getVariableByIdAsync(varId);
      if (!variable || variable.resolvedType !== "COLOR") continue;
      const modeId = collection.modes[0].modeId;
      const value = variable.valuesByMode[modeId];
      if (value && typeof value === "object" && "r" in value) {
        const rgb = value as RGB;
        results.push({
          id: variable.id,
          name: variable.name,
          hex: rgbToHex(rgb.r, rgb.g, rgb.b),
        });
      }
    }
  }
  return results;
}

async function getAllPaintStyles(): Promise<
  { id: string; name: string; hex: string }[]
> {
  const styles = await figma.getLocalPaintStylesAsync();
  const results: { id: string; name: string; hex: string }[] = [];
  for (const style of styles) {
    if (style.paints.length > 0 && isSolidPaint(style.paints[0])) {
      results.push({
        id: style.id,
        name: style.name,
        hex: hexFromPaint(style.paints[0]),
      });
    }
  }
  return results;
}

// ---------- Replace ----------

async function replaceColors(
  targets: ColorTarget[],
  newColor: ColorTarget,
  properties: PropertyType[],
  scope: ScanScope,
): Promise<{ fill: number; stroke: number; effect: number }> {
  const nodes = getTargetNodes(scope);
  const counts = { fill: 0, stroke: 0, effect: 0 };

  for (const node of nodes) {
    const sceneNode = node as SceneNode;

    for (const target of targets) {
      // --- Fills ---
      if (properties.includes("fill") && "fills" in sceneNode) {
        const fills = sceneNode.fills;
        if (fills !== figma.mixed && Array.isArray(fills)) {
          let matched = false;

          if (target.mode === "style" && target.styleId) {
            const styleId =
              "fillStyleId" in sceneNode
                ? (sceneNode as any).fillStyleId
                : undefined;
            if (styleId === target.styleId) matched = true;
          } else if (target.mode === "variable" && target.variableId) {
            for (const fill of fills) {
              if (
                isSolidPaint(fill) &&
                fill.boundVariables?.color?.id === target.variableId
              )
                matched = true;
            }
          } else if (target.mode === "solid" && target.hex) {
            for (const fill of fills) {
              if (isSolidPaint(fill) && hexFromPaint(fill) === target.hex.toUpperCase())
                matched = true;
            }
          }

          if (matched) {
            await applyColor(sceneNode, "fills", fills, target, newColor);
            counts.fill++;
          }
        }
      }

      // --- Strokes ---
      if (properties.includes("stroke") && "strokes" in sceneNode) {
        const strokes = sceneNode.strokes;
        if (Array.isArray(strokes)) {
          let matched = false;

          if (target.mode === "style" && target.styleId) {
            const styleId =
              "strokeStyleId" in sceneNode
                ? (sceneNode as any).strokeStyleId
                : undefined;
            if (styleId === target.styleId) matched = true;
          } else if (target.mode === "variable" && target.variableId) {
            for (const stroke of strokes) {
              if (
                isSolidPaint(stroke) &&
                stroke.boundVariables?.color?.id === target.variableId
              )
                matched = true;
            }
          } else if (target.mode === "solid" && target.hex) {
            for (const stroke of strokes) {
              if (isSolidPaint(stroke) && hexFromPaint(stroke) === target.hex.toUpperCase())
                matched = true;
            }
          }

          if (matched) {
            await applyColor(sceneNode, "strokes", strokes, target, newColor);
            counts.stroke++;
          }
        }
      }

      // --- Effects ---
      if (
        properties.includes("effect") &&
        "effects" in sceneNode &&
        target.mode === "solid" &&
        target.hex
      ) {
        const effects = (sceneNode as any).effects as readonly Effect[];
        if (Array.isArray(effects)) {
          const newEffects = [...effects];
          let changed = false;
          for (let i = 0; i < newEffects.length; i++) {
            const effect = newEffects[i];
            if (
              (effect.type === "DROP_SHADOW" || effect.type === "INNER_SHADOW") &&
              "color" in effect
            ) {
              const c = (effect as DropShadowEffect).color;
              const hex = rgbToHex(c.r, c.g, c.b);
              if (hex === target.hex.toUpperCase()) {
                if (newColor.mode === "solid" && newColor.hex) {
                  const rgb = hexToRgb(newColor.hex);
                  newEffects[i] = {
                    ...effect,
                    color: { r: rgb.r, g: rgb.g, b: rgb.b, a: c.a },
                  } as DropShadowEffect;
                  changed = true;
                }
              }
            }
          }
          if (changed) {
            (sceneNode as any).effects = newEffects;
            counts.effect++;
          }
        }
      }
    }
  }

  return counts;
}

async function applyColor(
  node: SceneNode,
  prop: "fills" | "strokes",
  paints: readonly Paint[],
  target: ColorTarget,
  newColor: ColorTarget,
): Promise<void> {
  if (newColor.mode === "style" && newColor.styleId) {
    if (prop === "fills" && "fillStyleId" in node) {
      (node as any).fillStyleId = newColor.styleId;
    } else if (prop === "strokes" && "strokeStyleId" in node) {
      (node as any).strokeStyleId = newColor.styleId;
    }
    return;
  }

  if (newColor.mode === "variable" && newColor.variableId) {
    const variable = await figma.variables.getVariableByIdAsync(
      newColor.variableId,
    );
    if (!variable) return;

    const newPaints = paints.map((p) => {
      if (!isSolidPaint(p)) return p;
      let shouldReplace = false;
      if (target.mode === "solid" && target.hex) {
        shouldReplace = hexFromPaint(p) === target.hex.toUpperCase();
      } else if (target.mode === "variable" && target.variableId) {
        shouldReplace = p.boundVariables?.color?.id === target.variableId;
      } else if (target.mode === "style") {
        shouldReplace = true;
      }
      if (shouldReplace) {
        return figma.variables.setBoundVariableForPaint(p, "color", variable);
      }
      return p;
    });

    if (prop === "fills") {
      (node as MinimalFillsMixin).fills = newPaints;
    } else {
      (node as MinimalStrokesMixin).strokes = newPaints;
    }
    return;
  }

  if (newColor.mode === "solid" && newColor.hex) {
    const rgb = hexToRgb(newColor.hex);
    if (prop === "fills" && "fillStyleId" in node) {
      (node as any).fillStyleId = "";
    } else if (prop === "strokes" && "strokeStyleId" in node) {
      (node as any).strokeStyleId = "";
    }

    const newPaints = paints.map((p) => {
      if (!isSolidPaint(p)) return p;
      let shouldReplace = false;
      if (target.mode === "solid" && target.hex) {
        shouldReplace = hexFromPaint(p) === target.hex.toUpperCase();
      } else if (target.mode === "variable" && target.variableId) {
        shouldReplace = p.boundVariables?.color?.id === target.variableId;
      } else if (target.mode === "style") {
        shouldReplace = true;
      }
      if (shouldReplace) {
        return {
          ...p,
          color: rgb,
          boundVariables: undefined,
        } as SolidPaint;
      }
      return p;
    });

    if (prop === "fills") {
      (node as MinimalFillsMixin).fills = newPaints;
    } else {
      (node as MinimalStrokesMixin).strokes = newPaints;
    }
  }
}

// ---------- Message handler ----------

figma.ui.onmessage = async (msg: any) => {
  if (msg.type === "scan") {
    const scope: ScanScope = msg.scope || "page";
    figma.ui.postMessage({ type: "scanning" });

    if (scope === "selection" && figma.currentPage.selection.length === 0) {
      figma.ui.postMessage({
        type: "scan-result",
        uniqueColors: [],
        allVariables: await getAllVariables(),
        allStyles: await getAllPaintStyles(),
        noSelection: true,
      });
      return;
    }

    const { colors } = await scanColors(scope);
    const allVariables = await getAllVariables();
    const allStyles = await getAllPaintStyles();

    // Build unique color summary keyed by property + color identity
    const uniqueColors = new Map<
      string,
      {
        hex: string;
        count: number;
        type: string;
        label: string;
        id?: string;
        property: string;
      }
    >();

    for (const c of colors) {
      let colorKey: string;
      let label: string;
      let id: string | undefined;
      if (c.type === "variable" && c.variableId) {
        colorKey = `var:${c.variableId}`;
        label = `${c.variableName} (${c.hex})`;
        id = c.variableId;
      } else if (c.type === "style" && c.styleId) {
        colorKey = `style:${c.styleId}`;
        label = `${c.styleName} (${c.hex})`;
        id = c.styleId;
      } else {
        colorKey = `solid:${c.hex}`;
        label = c.hex;
      }

      // Include property in the key so fill/stroke/effect are listed separately
      const key = `${c.property}:${colorKey}`;

      const existing = uniqueColors.get(key);
      if (existing) {
        existing.count++;
      } else {
        uniqueColors.set(key, {
          hex: c.hex,
          count: 1,
          type: c.type,
          label,
          id,
          property: c.property,
        });
      }
    }

    figma.ui.postMessage({
      type: "scan-result",
      uniqueColors: Array.from(uniqueColors.entries()).map(([key, v]) => ({
        key,
        ...v,
      })),
      allVariables,
      allStyles,
    });
  }

  if (msg.type === "replace") {
    const { targets, newColor, properties, scope } = msg;
    const counts = await replaceColors(
      targets as ColorTarget[],
      newColor as ColorTarget,
      properties as PropertyType[],
      (scope || "page") as ScanScope,
    );
    figma.ui.postMessage({ type: "replace-result", counts });
  }
};
