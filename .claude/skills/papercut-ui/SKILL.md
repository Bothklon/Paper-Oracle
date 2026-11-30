---
name: papercut-ui
description: Enforce a handcrafted Layered Paper Cut / Paper Theater visual style for web games (HTML/CSS/Inline SVG) and prevent generic AI dashboard UI traits. Use when designing screens, HUDs, modals, cards, or SVG assets.
---

# Paper Cut UI & Anti-AI-Slop Rules

Apply these rules across every screen (Title Screen, HUD, Gameplay Stage, Modals, and End Screens) so the entire game belongs to one unified craft world.

## 1. Visual Material & Depth (Required)
- **Unified Material:** Every UI surface (buttons, cards, panels, modals) must look like physical **cut paper, cloth ribbons, wood, or wax seals**—never flat web boxes.
- **Paper Texture:** Include a subtle SVG `<filter id="paper-grain">` (`feTurbulence` + low opacity) over paper surfaces so they feel matte and textured, not sterile digital vectors.
- **3-Layer Depth:** Separate foreground, midground, and background using layered `drop-shadow` elevation (Background: soft shadow → Characters/Props: medium shadow → Interactive Table/Buttons: crisp shadow).
- **Tactile Feedback:** Buttons must feel physical—solid paper/wood thickness with a pressed state (`translateY(2px)` + reduced shadow) on click/tap.
- **Hand-Cut Edges:** Prefer slightly organic/torn paper edges, ribbon tails, or stamped seals over sterile uniform rounded rectangles.

## 2. Hard Prohibitions (Anti-AI-Slop)
Never generate any of the following:
- Dark brown/black web dashboard boxes with thin 1px gold borders.
- Wide-tracked uppercase English subtitles above Thai headers (e.g., `D U S K  O F  C R O W N S`).
- Generic template cards (thin top color strip + circular icon + quoted motto + colored stat line).
- Glassmorphism (blurred translucent panels), neon glows, or dark SaaS gradients.
- Raw system emojis as primary game props/icons—draw clean, matte inline SVG shapes instead.

## 3. Layout & Copy Discipline
- **Mobile-First:** Design for vertical phone play (390×844) first; on desktop, frame it cleanly like a tabletop paper theater.
- **Short Copy Only:** Dialogue bubbles, tooltips, and card descriptions must stay within **1–2 concise lines**. Hide long rules or formulas inside an optional `?` modal.
- **Clean First Turn:** Never stack multiple tutorials, popups, and sidebars simultaneously on Turn 1. Show the playable stage plus **one single-sentence action prompt**.
- **Contrast Check:** Ensure locked/disabled items and secondary text remain clearly legible on cream/paper backgrounds (minimum readable contrast on mobile screens).
