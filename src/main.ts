import './style.css';
import { Game } from './game/Game';

const mount = document.getElementById('game-mount')!;
const ui = document.getElementById('ui-root')!;

new Game(mount, ui);
