# Raft Ruckus

A browser-based cooperative multiplayer raft game. Create a room, invite friends with a six-character code, and coordinate thrust to navigate the course.

## Features
- 2–4 players per room
- Shared raft movement and rotation
- Individual gas reserve with recharge
- Course walls, moving hazards, checkpoints and finish gate
- Keyboard and mobile touch controls
- Invite links and room codes
- Socket.IO over WebSockets

## Run locally
Requires Node.js 18 or newer.

```bash
npm install
npm start
```

Open `http://localhost:3000` in multiple browser tabs or devices on the same network. Create a room in one window and join from the others.

## Deploy to Vercel
1. Import this repository into Vercel.
2. Keep the project root as the repository root.
3. Use the Node.js runtime and enable Fluid Compute.
4. Deploy.

The frontend is served from `public/`. The Socket.IO endpoint is `/api/socket-io/socket.io` and is configured for WebSocket transport. Vercel WebSocket connections are subject to Function maximum duration and reconnects; see [Vercel WebSocket documentation](https://vercel.com/docs/functions/websockets).

### Multiplayer state note
This starter keeps active room state in the WebSocket function's process memory. Vercel can route connections to different function instances, so this in-memory room manager is suitable for local testing and a limited single-instance test, but it is not a durable cross-instance multiplayer backend. For reliable public rooms at scale, add shared room storage and cross-instance pub/sub (for example, Redis).

## Controls
- `W`, `A`, `S`, `D`: choose thrust direction
- Hold `Space`: blast gas
- Mobile: use the on-screen direction pad and blast button
