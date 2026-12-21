# Ask Anything loader motion

The current Ask Anything flow shows Thinking for 2.3 s, Analyzing for at least 2.6 s, then two playful lines that hold for 2.2 s and 3 s. In AIStatus, the star gently rotates and pulses while thinking, and three bars rise in sequence while analyzing. Each outgoing stage fades over 180 ms. Each word of the next stage and the final reply fades from a 10 px blur over 500 ms with a 200 ms stagger. AIStatus is the default, and the dot matrix and orbs variants use the same reveal. Skip jumps to the final text. Reduced motion shows a brief static Thinking state, then the full reply.

## Reference studies for the earlier slideshow

The supplied Craftwork clip is 11.90 seconds long. I sampled 357 frames at 30 fps. Frame times below are approximate.

| State | Trigger | Reference start | Portfolio behavior |
| --- | --- | --- | --- |
| Idle | Open Ask Anything | Outside the clip | Show the existing prompt and input. |
| Thinking | Submit a question | 0.00 s | Show a scattered 5 × 5 dot pattern. Introduce the first portfolio slide at 0.90 s. |
| Reading | First timed change | 2.45 s | Sweep across the dots in rows. Keep the first slide visible. |
| Connecting | Second timed change | 5.27 s | Sweep around the dot grid. Show the second portfolio slide. |
| Wrapping up | Third timed change | 8.07 s | Sweep diagonally. Keep the second slide visible. |
| Ready | Sequence and reply both finish | About 10.90 s | Show a checkmark and a green badge. Hold for 850 ms, then release the final reply. |

The observed badge resize settles in about 250–300 ms. Label and icon clarity return in about 270–330 ms. Position samples suggest a fast start and soft settle. The source easing function is unavailable. The implementation uses a 300 ms scale transition on the badge surface and a 180 ms letter reveal with 11 ms stagger. The matrix loops with a 1,200 ms opacity wave. The reply and slides reuse the portfolio's 220 ms text entrance.

The existing dialog, question field, reply status, and Skip to reply button provide the interaction. The loader uses the site's mono font, theme surfaces, green availability color, and shadow. It adds component tokens for geometry and timing. The first slide holds for 4.37 s and the second for at least 5.63 s. Skip, reset, and close interrupt the sequence. Reduced motion uses the existing brief static thinking state, then shows the reply.

## AIStatus variant

The 21.02 s clip contains two runs. I sampled 631 frames at 30 fps and used the first run. The observed states are thinking (0.00 s), lookup (about 1.93 s), analysis (about 4.36 s), writing (about 6.55 s), and completed with reply (about 8.75 s). Labels and icons blur between states over roughly 160–220 ms. The timer advances in whole seconds. The first portfolio slide appears at 0.35 s and holds for 4 seconds. The second starts at 4.35 s and holds for 4.4 seconds. The finished state shows the measured elapsed time alongside the reply.

The portfolio uses a small, borderless status row with site typography, muted metadata, and simple text icons. The source's domain, illustration, and reply are replaced with portfolio content.

## Depth Orbs variant

The 9.13 s clip shows four loaders side by side. I sampled 274 frames at 30 fps. This variant uses the three-orb example. The group rotates continuously, while the dots cycle between sharp foreground and softer background positions. Frame pairs show a roughly 2.2 s visual repeat for that example. The portfolio uses a linear group rotation and an ease-in-out depth cycle with a one-third-cycle phase offset per dot. The source clip has no resolved state. Ask Anything replaces the orbs with the portfolio checkmark when the reply is ready.

## Try the variants

Open Ask Anything on any portfolio page. The default is AIStatus. Add `?ask-loader=dots` for the dot matrix or `?ask-loader=orbs` for Depth Orbs. Each variant uses the same dialog, response, and skip control. The longer on-screen reading time is intentional. These are CSS animations, and the underlying status text remains readable with animations disabled.
