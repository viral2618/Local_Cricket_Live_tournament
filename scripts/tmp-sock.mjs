import { io } from 'socket.io-client';
import jwt from 'jsonwebtoken';
const API='http://localhost:4000';
const token=jwt.sign({id:'00000000-0000-0000-0000-000000000001',email:'a@b.com',role:'admin'}, process.env.JWT_SECRET||'secret', {algorithm:'HS256',issuer:'cricket-live',audience:'cricket-live-client'});
const s=io(API,{transports:['websocket'],auth:{token}});
s.on('connect',()=>{ console.log('c'); s.emit('score:update',{matchId:'00000000-0000-0000-0000-000000000000',score:{runs:1,lastBalls:['1']}}); setTimeout(()=>process.exit(0),1500); });
s.on('connect_error',e=>{console.error(e.message); process.exit(1);});
