"use client";

/**
 * AnimateBox.dev — Swell Lens (React)
 * https://animatebox.dev
 *
 * Thin client wrapper around createSwellLens. Children must include
 * elements marked with data-line.
 *
 * © AnimateBox.dev — free / licensed use per product terms.
 */

import { useEffect, useRef } from "react";
import { createSwellLens } from "./swell-lens.js";
import "./SwellLens.css";

/**
 * @param {{
 *   children?: import("react").ReactNode,
 *   letter?: number,
 *   stagger?: number,
 *   magnify?: number,
 *   radius?: number,
 *   before?: number,
 *   after?: number,
 *   front?: number,
 *   fadeIn?: number,
 *   accent?: number,
 *   shrink?: number,
 *   autoplay?: boolean,
 *   replayOnClick?: boolean,
 *   color?: string | null,
 *   lensColor?: string | null,
 *   className?: string,
 *   as?: keyof HTMLElementTagNameMap,
 * }} props
 */
export function SwellLens({
  children,
  letter = 0.04,
  stagger = 0.45,
  magnify = 1.9,
  radius = 1.6,
  before = 1.5,
  after = 1,
  front = 1.2,
  fadeIn = 0.7,
  accent = 2,
  shrink = 0.3,
  autoplay = true,
  replayOnClick = true,
  color = null,
  lensColor = null,
  className = "",
  as: Tag = "div",
}) {
  const rootRef = useRef(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;

    const instance = createSwellLens(root, {
      letter,
      stagger,
      magnify,
      radius,
      before,
      after,
      front,
      fadeIn,
      accent,
      shrink,
      autoplay,
      replayOnClick,
      color,
      lensColor,
    });

    return () => instance.destroy();
  }, [
    letter,
    stagger,
    magnify,
    radius,
    before,
    after,
    front,
    fadeIn,
    accent,
    shrink,
    autoplay,
    replayOnClick,
    color,
    lensColor,
    children,
  ]);

  return (
    <Tag
      ref={rootRef}
      className={`ab-swell-lens ${className}`.trim()}
      data-animatebox="swell-lens"
      data-ab-brand="AnimateBox.dev"
    >
      {children}
    </Tag>
  );
}

export default SwellLens;
