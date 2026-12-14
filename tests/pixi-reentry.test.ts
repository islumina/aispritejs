import { Sprite, Texture } from "pixi.js";
import { expect, it, onTestFinished } from "vitest";
import { createPixiSpriteAnimator } from "../src/pixi/index.js";

class GameSprite extends Sprite {
  onTextureChange?: (texture: Texture) => void;

  override get texture(): Texture {
    return super.texture;
  }

  override set texture(texture: Texture) {
    super.texture = texture;
    this.onTextureChange?.(texture);
  }
}

function bind(onReadSecondTexture?: () => void) {
  const textures = {
    a: new Texture({ label: "a", defaultAnchor: { x: 0.25, y: 0.5 } }),
    b: new Texture({ label: "b", defaultAnchor: { x: 0.75, y: 1 } }),
  };
  const sprite = new GameSprite();
  const view = createPixiSpriteAnimator(
    sprite,
    {
      animations: { walk: ["a", "b"] },
      inputs: {},
      states: { walk: { animation: "walk", loop: true } },
      transitions: [],
    },
    {
      a: textures.a,
      get b() {
        onReadSecondTexture?.();
        return textures.b;
      },
    },
  );
  onTestFinished(() => {
    view.dispose();
    if (!sprite.destroyed) sprite.destroy();
    textures.a.destroy(true);
    textures.b.destroy(true);
  });
  return { sprite, textures, view };
}

it("keeps the reset frame when a texture map getter resets the animator", () => {
  let reset: (() => void) | undefined;
  const { sprite, view } = bind(() => reset?.());
  reset = view.reset;
  view.update(100);
  expect(view.activeFrameKey).toBe("a");
  expect(sprite.texture.label).toBe("a");
  expect([sprite.anchor.x, sprite.anchor.y]).toEqual([0.25, 0.5]);
});

it("keeps the reset frame's anchor when the sprite texture setter resets the animator", () => {
  const { sprite, textures, view } = bind();
  sprite.onTextureChange = (texture) => {
    if (texture === textures.b) view.reset();
  };
  view.update(100);
  expect(view.activeFrameKey).toBe("a");
  expect(sprite.texture).toBe(textures.a);
  expect([sprite.anchor.x, sprite.anchor.y]).toEqual([0.25, 0.5]);
});

it("stops syncing when the sprite texture setter disposes the animator and destroys the sprite", () => {
  const { sprite, view } = bind();
  sprite.onTextureChange = () => {
    view.dispose();
    sprite.destroy();
  };
  expect(() => view.update(100)).not.toThrow();
  expect(view.disposed).toBe(true);
  expect(sprite.destroyed).toBe(true);
});
