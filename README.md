# Raft Ruckus

A browser-based cooperative multiplayer raft game. Create a room, invite friends with a six-character code, and coordinate thrust to navigate the course.

## Features

- 2–4 players per room
- Shared raft movement and rotation
- Individual gas reserve with recharge
- Course walls, moving hazards, checkpoints and finish gate
- Keyboard and mobile touch controls
- Invite links and room codes
- Real-time multiplayer using Socket.IO WebSockets

## Run locally

Requires Node.js 18 or newer.

```bash
npm install
npm start
```

Open `http://localhost:3000` in multiple browser tabs or devices on the same network. Create a room in one window and join from the others.

## Deployment

Deploy the backend and frontend separately.

### 1. Backend on Render

Create a **Web Service** connected to this repository.

| Setting | Value |
|---|---|
| Root Directory | Leave blank |
| Runtime | Node |
| Build Command | `npm install` |
| Start Command | `npm start` |

After creating the service, copy its public URL, for example `https://your-game-server.onrender.com`.

Then add this environment variable in Render:

| Key | Value |
|---|---|
| `CLIENT_URL` | Your Vercel frontend URL, e.g. `https://your-game.vercel.app` |

If you have multiple frontend domains, separate them with commas. Redeploy the backend after setting the variable.

### 2. Frontend on Vercel

Import the same repository as a separate Vercel project.

| Setting | Value |
|---|---|
| Root Directory | `public` |
| Framework Preset | Other |
| Build Command | Leave empty |
| Output Directory | Leave empty |
| Install Command | Leave empty |

Before deploying the frontend, edit `public/game.js` and replace:

```js
'https://YOUR-RENDER-SERVICE.onrender.com'
```

with your actual Render service URL. Commit the change and deploy the Vercel project.

The frontend connects directly to Render using Socket.IO at `/socket.io`.

## Environment variables

- `PORT`: supplied automatically by Render.
- `CLIENT_URL`: allowed frontend origin(s), comma-separated. If omitted, Socket.IO CORS allows all origins; set this to your Vercel domain for production.

## Controls

- `W`, `A`, `S`, `D`: choose thrust direction
- Hold `Space`: blast gas
- Mobile: use the on-screen direction pad and blast button

## Hosting note

Render's free web services can spin down after inactivity. An active game connection keeps the service in use, but a quiet service may take time to wake for the next player. For a continuously available game server, use an always-on paid instance.
