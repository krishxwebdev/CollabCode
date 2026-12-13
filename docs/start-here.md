# Start here — CollabCode ko samjho aur chalao

Tumhara project ek shared coding room hai: account banao, room kholo, friend ko invite karo, aur same JavaScript file mein saath code likho. Ab learning ka focus hai: har action browser se database tak kaise pahunchta hai.

## 1. App chalana

Project terminal mein:

```powershell
cd D:\Intern_Projects\CollabCode
npm ci
npm run build
npm start
```

Default link: **http://localhost:3001**. `npm ci` exact locked packages install karta hai; existing installation par ise har baar chalane ki zaroorat nahi. `npm run build` frontend check aur bundle karta hai. `npm start` server start karta hai. Terminal mein Ctrl+C server band karta hai.

Pichhli preview session port 3003 par thi. Agar 3001 busy ho aur tum 3003 use karna chaho, same PowerShell terminal mein:

```powershell
$env:PORT = '3003'
$env:APP_ORIGIN = 'http://localhost:3003'
npm start
```

Tab link **http://localhost:3003** hoga. PORT aur APP_ORIGIN dono match hone chahiye. Ek hi local database folder ko ek samay par ek backend process use kare.

## 2. App use karna

1. Create an account se apna account banao. Sign in existing account ke liye hai.
2. Create room par click karke naam do, jaise DSA practice.
3. Editor load hone ke baad `main.js` mein code likho. Ye release code edit karti hai; execute nahi karti.
4. Invite & manage mein Editor ya Viewer permission select karke link banao.
5. Doosre browser profile/Incognito window mein second account se link accept karo.
6. Dono editors mein changes dekho. All changes saved ka matlab database ne write confirm kiya.
7. Owner Members tab mein role change/remove kar sakta hai. Room settings se rename/delete hota hai.

Localhost tumhare apne computer ko point karta hai. Ye link doosre laptop par share karne se tumhara server nahi khulega. Cross-device demo ke liye hosting ya configured network access alag step hai.

## 3. Aaj ka concept: Create Room ka safar

```text
Create room form
   ↓ name ko JSON mein bhejta hai
POST /api/rooms
   ↓ session check: kaun request kar raha hai?
Name validation
   ↓ valid name: transaction shuru
Room + owner membership + main.js document
   ↓ sab writes successful: commit
201 Created + room ID
   ↓ React returned ID use karta hai
Room screen opens
```

**Frontend:** form aur screen. **Backend:** request receive karke rules check karta hai. **API:** frontend/backend ke beech request ka agreed format. **Database:** saved data rakhta hai. **Transaction:** related database writes ko ek saath successful ya failed banata hai.

## 4. Ye files is order mein padho

| File | Kya samajhna hai |
|---|---|
| [frontend/src/api.ts](../frontend/src/api.ts) | fetch se request kaise bhejte hain |
| [backend/src/product.js](../backend/src/product.js) | request pe session aur middleware kaise lagte hain |
| [backend/src/rooms.js](../backend/src/rooms.js) | POST /rooms handler aur uski transaction |
| [backend/migrations/001_initial.sql](../backend/migrations/001_initial.sql) | room, membership, document ki tables |
| [frontend/src/App.tsx](../frontend/src/App.tsx) | CreateRoom component response ke baad kya karta hai |

`backend/src/app.js` purana notes exercise hai. Main application ka Express setup `product.js` hai—dono ko mix mat karna.

## 5. Tumhari first practice

Browser Developer Tools mein Network tab kholo, phir ek room create karo. `/api/rooms` request select karke likho:

- HTTP method kya tha?
- Request body mein kaunsa field tha?
- Response status aur room ID kya tha?
- Agar document INSERT fail ho jaye, transaction room ko kyun rollback karegi?

Answers apne words mein explain karo. Next lesson ke liye [phase-by-phase course](course.md) follow karo. Complete documentation ka map [README](../README.md) mein hai.
