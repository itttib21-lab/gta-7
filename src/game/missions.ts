import { DIFFICULTY_CONFIGS, LANDMARKS, MISSIONS } from './constants';
import { Actor, ExplosiveProp, PickupKind, WorldPickup } from './entities';
import {
  DialogueLine,
  DifficultyConfig,
  MissionDef,
  MissionMarkerInfo,
  ProtagonistId,
  WeaponId,
  WeatherType,
} from './types';
import { Vehicle, VehicleRole } from './vehicles';

export interface MissionHost {
  playerX: number;
  playerZ: number;
  playerVehicle: Vehicle | null;
  wantedLevel: number;
  getDifficulty?: () => DifficultyConfig;
  getCoopPlayers?: () => { x: number; z: number; inVehicle: boolean }[];
  spawnVehicle: (
    type: Vehicle['type'],
    x: number,
    z: number,
    yaw: number,
    role: VehicleRole,
    color?: number
  ) => Vehicle;
  spawnActor: (
    role: Actor['role'],
    x: number,
    z: number,
    weapon: WeaponId,
    hp?: number,
    missionTag?: string
  ) => Actor;
  spawnPickup: (kind: PickupKind, x: number, z: number, value: number, missionTag?: string) => WorldPickup;
  spawnExplosive: (x: number, z: number, kind: 'barrel' | 'cargo_depot', missionTag?: string) => ExplosiveProp;
  clearMissionEntities: () => void;
  setWantedLevel: (stars: number) => void;
  setWeather: (w: WeatherType) => void;
  setProtagonist: (p: ProtagonistId) => void;
  unlockProtagonist?: (p: ProtagonistId) => void;
  queueDialogue: (lines: DialogueLine[]) => void;
  unlockWeapon: (w: WeaponId, ammo: number) => void;
  grantArmor: (amount: number) => void;
  addCash: (amount: number) => void;
  playCheckpointSound: () => void;
  onMissionComplete: (mission: MissionDef, isFinal: boolean) => void;
  onMissionFailed: (reason: string) => void;
}

export interface MissionHudState {
  activeMission: MissionDef | null;
  objectiveText: string;
  subText: string;
  timerSeconds: number | null;
  bossName: string | null;
  bossHpRatio: number | null;
  markers: MissionMarkerInfo[];
}

export class MissionManager {
  public activeMission: MissionDef | null = null;
  public completedMissions: Set<number> = new Set();
  public stage = 0;

  private objectiveText = '';
  private subText = '';
  private timer: number | null = null;
  private markers: MissionMarkerInfo[] = [];

  // Shared entity handles
  private targetVehicle: Vehicle | null = null;
  private chaseVehicles: Vehicle[] = [];
  private missionActors: Actor[] = [];
  private missionPickups: WorldPickup[] = [];
  private missionProps: ExplosiveProp[] = [];
  private bossActor: Actor | null = null;

  // Multi-point / stealth scan / hold-timer states
  private checkpoints: { x: number; z: number; label?: string }[] = [];
  private checkpointIdx = 0;
  private holdProgress = 0;
  private holdTarget = 0;
  private waveSpawned = false;

  public getNextStoryMission(): MissionDef | null {
    for (const m of MISSIONS) {
      if (!this.completedMissions.has(m.id)) return m;
    }
    return null;
  }

  public startMission(missionId: number, host: MissionHost): void {
    const def = MISSIONS.find((m) => m.id === missionId);
    if (!def) return;

    this.abortMission(host);
    this.activeMission = def;
    this.stage = 0;
    this.timer = null;
    this.markers = [];
    this.targetVehicle = null;
    this.chaseVehicles = [];
    this.missionActors = [];
    this.missionPickups = [];
    this.missionProps = [];
    this.bossActor = null;
    this.checkpoints = [];
    this.checkpointIdx = 0;
    this.holdProgress = 0;
    this.holdTarget = 0;
    this.waveSpawned = false;

    host.setProtagonist(def.protagonist);

    switch (def.id) {
      case 1:
        this.setupMission1(host);
        break;
      case 2:
        this.setupMission2(host);
        break;
      case 3:
        this.setupMission3(host);
        break;
      case 4:
        this.setupMission4(host);
        break;
      case 5:
        this.setupMission5(host);
        break;
      case 6:
        this.setupMission6(host);
        break;
      case 7:
        this.setupMission7(host);
        break;
      case 8:
        this.setupMission8(host);
        break;
      case 9:
        this.setupMission9(host);
        break;
      case 10:
        this.setupMission10(host);
        break;
      case 11:
        this.setupMission11(host);
        break;
      case 12:
        this.setupMission12(host);
        break;
      case 13:
        this.setupMission13(host);
        break;
      case 14:
        this.setupMission14(host);
        break;
      case 15:
        this.setupMission15(host);
        break;
      case 16:
        this.setupMission16(host);
        break;
      case 17:
        this.setupMission17(host);
        break;
      case 18:
        this.setupMission18(host);
        break;
      case 19:
        this.setupMission19(host);
        break;
      case 20:
        this.setupMission20(host);
        break;
      case 21:
        this.setupMission21(host);
        break;
    }

    this.applyMissionDifficulty(def.id, host);
  }

  /**
   * Scales missions according to DifficultyLevel:
   * - 'classic': standard missions
   * - 'hard': key missions (M3, M5, M6, M7, M11-M15) get tougher guards, tighter timers & stronger Final Boss
   * - 'expert': ALL 15 missions are intensified + Final Boss «Cerberus V12» gets heavier armor & roof machine-gun turret!
   */
  private applyMissionDifficulty(missionId: number, host: MissionHost): void {
    const diff = host.getDifficulty ? host.getDifficulty() : DIFFICULTY_CONFIGS.classic;
    if (diff.id === 'classic') return;

    const isExpert = diff.id === 'expert';
    const isHardKeyMission = [3, 5, 6, 7, 11, 12, 13, 14, 15].includes(missionId);
    if (!isExpert && !isHardKeyMission) return;

    // Tighten timers & lengthen hold objectives
    if (this.timer !== null) {
      this.timer = Math.max(45, Math.round(this.timer * diff.missionTimerMul));
    }
    if (this.holdTarget > 0) {
      this.holdTarget = Number((this.holdTarget * diff.missionHoldMul).toFixed(1));
    }

    const tag = `m${missionId}`;
    switch (missionId) {
      case 1:
        // Expert-only ambush along the delivery route to Bayside Marina
        this.missionActors.push(
          host.spawnActor('syndicate', 238, 178, 'smg', 85, tag),
          host.spawnActor('syndicate', 252, 192, 'rifle', 85, tag)
        );
        this.chaseVehicles.push(host.spawnVehicle('suv', 105, 175, Math.PI / 2, 'syndicate_chase', 0x18181b));
        this.subText = '⚠ ЭКСПЕРТ: Синдикат устроил перехват на пути в Бэйсайд-Марину!';
        break;
      case 2:
        this.missionActors.push(
          host.spawnActor('syndicate', -168, -182, 'smg', 85, tag),
          host.spawnActor('syndicate', -182, -168, 'rifle', 85, tag)
        );
        this.chaseVehicles.push(host.spawnVehicle('muscle', -105, -175, -Math.PI / 2, 'syndicate_chase', 0x7f1d1d));
        this.subText = '⚠ ЭКСПЕРТ: Усиленная элитная засада и перехватчик в Чайнатауне!';
        break;
      case 3:
        this.missionActors.push(
          host.spawnActor('syndicate', 18, 282, 'smg', 85, tag),
          host.spawnActor('syndicate', 38, 298, 'rifle', 85, tag)
        );
        if (isExpert) {
          this.missionActors.push(host.spawnActor('syndicate', 28, 276, 'rifle', 95, tag));
          this.chaseVehicles.push(host.spawnVehicle('suv', 35, 245, 0, 'syndicate_chase', 0x18181b));
        }
        break;
      case 4:
        // Expert adds active syndicate hunters during hacking
        this.chaseVehicles.push(host.spawnVehicle('suv', -35, -105, 0, 'syndicate_chase', 0x18181b));
        this.missionActors.push(host.spawnActor('syndicate', -62, -112, 'rifle', 90, tag));
        this.subText = '⚠ ЭКСПЕРТ: Взлом узлов «Эгиды» занимает больше времени — на хвосте элита!';
        break;
      case 5:
        this.chaseVehicles.push(host.spawnVehicle('supercar', 245, -105, 0, 'syndicate_chase', 0xe11d48));
        if (isExpert) {
          this.chaseVehicles.push(host.spawnVehicle('muscle', 35, -35, Math.PI / 2, 'syndicate_chase', 0x18181b));
          this.subText = '⚠ ЭКСПЕРТ: Жёсткий таймер и 3 перехватчика на трассе!';
        }
        break;
      case 6:
        this.missionActors.push(
          host.spawnActor('syndicate', -582, 4, 'smg', 88, tag),
          host.spawnActor('syndicate', -562, 46, 'rifle', 92, tag)
        );
        if (isExpert) {
          this.missionActors.push(host.spawnActor('syndicate', -595, 42, 'rifle', 95, tag));
          this.chaseVehicles.push(host.spawnVehicle('suv', -550, 22, Math.PI, 'syndicate_chase', 0x18181b));
        }
        break;
      case 7:
        this.missionActors.push(
          host.spawnActor('syndicate', LANDMARKS.canyonSpeedway.x - 24, LANDMARKS.canyonSpeedway.z + 18, 'rifle', 92, tag),
          host.spawnActor('syndicate', LANDMARKS.canyonSpeedway.x + 24, LANDMARKS.canyonSpeedway.z - 18, 'smg', 88, tag)
        );
        if (isExpert) {
          this.missionActors.push(host.spawnActor('syndicate', LANDMARKS.canyonSpeedway.x, LANDMARKS.canyonSpeedway.z + 28, 'rifle', 96, tag));
          this.chaseVehicles.push(host.spawnVehicle('suv', LANDMARKS.canyonSpeedway.x + 35, LANDMARKS.canyonSpeedway.z, 0, 'syndicate_chase', 0x7f1d1d));
        }
        break;
      case 8:
        // Expert reinforces assault on Dima's Garage
        this.missionActors.push(
          host.spawnActor('syndicate', -35, 78, 'rifle', 90, tag),
          host.spawnActor('syndicate', -76, 86, 'rifle', 90, tag),
          host.spawnActor('syndicate', -50, 108, 'smg', 88, tag)
        );
        this.objectiveText = `Отрази усиленный штурм на Гараж Димы (осталось ${this.missionActors.length})`;
        break;
      case 9:
        // Expert adds armed guards & pursuit SUV at the police impound
        this.missionActors.push(
          host.spawnActor('police', -78, 26, 'smg', 95, tag),
          host.spawnActor('police', -62, 26, 'rifle', 95, tag)
        );
        this.chaseVehicles.push(host.spawnVehicle('suv', -35, 35, -Math.PI / 2, 'syndicate_chase', 0x0f172a));
        break;
      case 10:
        this.missionActors.push(
          host.spawnActor('syndicate', -365, -24, 'rifle', 95, tag),
          host.spawnActor('syndicate', -385, 35, 'rifle', 95, tag),
          host.spawnActor('syndicate', -335, -105, 'smg', 90, tag)
        );
        this.chaseVehicles.push(host.spawnVehicle('suv', -355, -55, 0, 'syndicate_chase', 0x18181b));
        break;
      case 11: {
        const vx = LANDMARKS.vistaVilla.x;
        const vz = LANDMARKS.vistaVilla.z;
        this.missionActors.push(
          host.spawnActor('syndicate', vx - 14, vz + 22, 'rifle', 95, tag),
          host.spawnActor('syndicate', vx + 14, vz + 22, 'rifle', 95, tag)
        );
        if (isExpert) {
          this.missionActors.push(host.spawnActor('syndicate', vx, vz + 28, 'rifle', 105, tag));
          this.chaseVehicles.push(host.spawnVehicle('supercar', 245, -352, Math.PI / 2, 'syndicate_chase', 0x7f1d1d));
        }
        break;
      }
      case 12:
        this.missionActors.push(
          host.spawnActor('syndicate', -32, 444, 'rifle', 95, tag),
          host.spawnActor('syndicate', 58, 446, 'rifle', 95, tag)
        );
        if (isExpert) {
          this.missionActors.push(host.spawnActor('syndicate', -92, 452, 'rifle', 105, tag));
          this.chaseVehicles.push(host.spawnVehicle('suv', 10, 415, 0, 'syndicate_chase', 0x18181b));
        }
        break;
      case 13:
        this.chaseVehicles.push(host.spawnVehicle('muscle', 35, -35, Math.PI / 2, 'syndicate_chase', 0x7f1d1d));
        if (isExpert) {
          this.chaseVehicles.push(host.spawnVehicle('suv', -35, -105, 0, 'syndicate_chase', 0x18181b));
          this.missionActors.push(
            host.spawnActor('syndicate', 10, -40, 'rifle', 95, tag),
            host.spawnActor('syndicate', 100, -42, 'rifle', 95, tag)
          );
          this.subText = '⚠ ЭКСПЕРТ: Узлы «Эгиды» охраняет элита, а время сокращено!';
        }
        break;
      case 14:
        this.missionActors.push(
          host.spawnActor('syndicate', -82, -106, 'rifle', 95, tag),
          host.spawnActor('syndicate', -58, -106, 'rifle', 95, tag)
        );
        if (isExpert) {
          this.missionActors.push(host.spawnActor('syndicate', -70, -102, 'rifle', 105, tag));
          this.chaseVehicles.push(host.spawnVehicle('suv', -35, -105, -Math.PI / 2, 'syndicate_chase', 0x18181b));
        }
        break;
      case 15:
        if (this.targetVehicle) {
          this.targetVehicle.maxHp = diff.bossCarHp;
          this.targetVehicle.hp = diff.bossCarHp;
          this.targetVehicle.enableBossTurret(diff.bossCarHasTurret);
        }
        this.chaseVehicles.push(host.spawnVehicle('muscle', 35, -18, 0, 'syndicate_chase', 0x991b1b));
        if (isExpert) {
          this.chaseVehicles.push(host.spawnVehicle('suv', 60, -35, 0, 'syndicate_chase', 0x0f172a));
          this.subText = '⚠ ЭКСПЕРТ: На «Цербер V12» установлен тяжёлый пулемёт и усиленная броня — уклоняйся от очередей!';
        } else {
          this.subText = '⚠ СЛОЖНО: Усиленный «Цербер V12» и увеличенный кортеж Красса!';
        }
        break;
    }
  }

  public abortMission(host: MissionHost): void {
    this.activeMission = null;
    this.stage = 0;
    this.timer = null;
    this.objectiveText = '';
    this.subText = '';
    this.markers = [];
    this.targetVehicle = null;
    this.chaseVehicles = [];
    this.missionActors = [];
    this.missionPickups = [];
    this.missionProps = [];
    this.bossActor = null;
    host.clearMissionEntities();
  }

  // =========================================================
  // ACT I: МАТЕО SOLO (M1–M3 → M3 UNLOCKS ВИКИ!)
  // =========================================================

  // M1: УТРО В БЭЙСАЙД-МАРИНЕ (Deliver muscle car «Валькирия V8» to Bayside Marina -> Sol Beach -> Dima's Garage)
  private setupMission1(host: MissionHost): void {
    this.objectiveText = 'Сядь в маслкар «Валькирия V8» и доставь его в Бэйсайд-Марину';
    this.subText = 'Классический V8 ждёт у гаража — нажми [F], чтобы сесть за руль';

    this.targetVehicle = host.spawnVehicle('muscle', -46, 95, Math.PI / 2, 'mission_ally', 0xdc2626);

    host.queueDialogue([
      {
        speaker: 'dima',
        speakerName: 'Дима «Гаечный»',
        role: 'Гараж Морро-Сол',
        text: 'Матео, «Валькирия V8» готова как с завода! Отгони её клиенту в новый яхт-квартал Бэйсайд-Марина и забери расчёт у кафе «Тропикана».',
        duration: 5.5,
        isPhone: true,
      },
      {
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        role: 'Морро-Сол',
        text: 'Звук мотора — песня! Еду в Бэйсайд-Марину, заодно посмотрим, что творится на набережной.',
        duration: 4.5,
      },
    ]);
  }

  // M2: ФОНАРИ ЧАЙНАТАУНА (Ride cyberbike «Вайпер-900» through Neon Chinatown, fight ambush, deliver encrypted drive)
  private setupMission2(host: MissionHost): void {
    this.objectiveText = 'Оседлай кибербайк «Вайпер-900» и забери шифр-диск у Арок Чайнатауна';
    this.subText = 'Пистолет «Сокол-9» открыт (слот 2) — берегись засады синдиката «Эклипс»!';
    host.unlockWeapon('pistol', 110);

    this.targetVehicle = host.spawnVehicle('moto', -46, 92, 0, 'mission_ally', 0xff2a6d);
    const cx = LANDMARKS.chinatownArch.x;
    const cz = LANDMARKS.chinatownArch.z;
    this.missionPickups.push(host.spawnPickup('mission_stash', cx, cz + 6, 400, 'm2_disk'));
    this.missionActors.push(
      host.spawnActor('syndicate', cx - 8, cz + 12, 'pistol', 55, 'm2'),
      host.spawnActor('syndicate', cx + 8, cz + 12, 'pistol', 55, 'm2'),
      host.spawnActor('syndicate', cx, cz - 10, 'pistol', 60, 'm2')
    );
    host.spawnPickup('health', cx + 12, cz + 2, 50, 'm2');

    host.queueDialogue([
      {
        speaker: 'elena',
        speakerName: 'Елена Вега',
        role: 'Связной',
        text: 'Хакер из Неон-Чайнатауна обещает стереть долг Димы из банковской базы, если ты привезёшь ей чёрный диск с площади у Красных Арок.',
        duration: 5.5,
        isPhone: true,
      },
      {
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        role: 'На байке',
        text: 'Принял. Беру «Вайпер-900» и мчу на северо-запад, в Чайнатаун!',
        duration: 4.0,
      },
    ]);
  }

  // M3: СЕРВЕР НА ПРИЧАЛЕ (Mateo rescues Viki's black-box server at Port San Lazaro → UNLOCKS ВИКИ!)
  private setupMission3(host: MissionHost): void {
    this.objectiveText = 'Прорвись в Порт Сан-Лазаро и отбей серверный кейс Вики!';
    this.subText = 'Уничтожь охрану «Эклипса» у доков и забери золотой кейс';
    host.unlockWeapon('pistol', 140);
    host.grantArmor(60);

    host.spawnVehicle('muscle', LANDMARKS.chinatownArch.x + 10, LANDMARKS.chinatownArch.z + 6, Math.PI, 'mission_ally', 0xf59e0b);

    const sx = 28;
    const sz = 290;
    this.missionPickups.push(host.spawnPickup('mission_stash', sx, sz, 900, 'm3_server'));
    this.missionActors.push(
      host.spawnActor('syndicate', sx - 9, sz - 6, 'pistol', 60, 'm3'),
      host.spawnActor('syndicate', sx + 9, sz - 6, 'pistol', 60, 'm3'),
      host.spawnActor('syndicate', sx - 5, sz + 7, 'smg', 70, 'm3'),
      host.spawnActor('syndicate', sx + 6, sz + 7, 'pistol', 65, 'm3')
    );
    host.spawnPickup('health', sx - 16, sz - 12, 60, 'm3');
    host.spawnPickup('armor', sx + 16, sz - 12, 60, 'm3');

    host.queueDialogue([
      {
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        role: 'Зашифрованная линия',
        text: 'Матео! Люди «Эклипса» накрыли мой ретранслятор и утащили главный сервер на причал Сан-Лазаро! Отбей его — и я в деле с тобой до конца!',
        duration: 5.8,
        isPhone: true,
      },
    ]);
  }

  // =========================================================
  // ACT II: МАТЕО + ВИКИ PARALLEL INTERSECTING ARCS (M4–M6 → M6 UNLOCKS ДЭННИ!)
  // =========================================================

  // M4: ЦИФРОВОЙ СЛЕД «ЭГИДЫ» (Viki's solo debut: quiet hack of 3 city Aegis nodes -> return to Chinatown Hideout)
  private setupMission4(host: MissionHost): void {
    this.checkpoints = [
      { x: LANDMARKS.bank.x, z: LANDMARKS.bank.z, label: 'Узел 1: Федеральный Банк' },
      { x: LANDMARKS.centralPlaza.x, z: LANDMARKS.centralPlaza.z, label: 'Узел 2: Центральный Парк' },
      { x: LANDMARKS.beachPier.x, z: LANDMARKS.beachPier.z, label: 'Узел 3: Пирс Сол-Бич' },
    ];
    this.checkpointIdx = 0;
    this.holdProgress = 0;
    this.holdTarget = 5.0;

    this.objectiveText = 'Взломай 1-й узел слежки «Эгида» у Федерального Банка (1 / 3)';
    this.subText = 'Тихая операция Вики: подъедь к голубому маяку и удерживай позицию 5 сек';

    host.spawnVehicle('sports', LANDMARKS.vikiHideout.x + 35, LANDMARKS.vikiHideout.z + 5, Math.PI / 2, 'mission_ally', 0x05d9e8);

    host.queueDialogue([
      {
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        role: 'Штаб в Чайнатауне',
        text: 'Пока Матео проверяет слухи в гоночном клубе Виста-Хайтс, я вскрою городскую сеть «Эгида». Три узла — тихо, без шума.',
        duration: 5.6,
      },
    ]);
  }

  // M5: КОРОЛИ ВИСТА-ХАЙТС (Mateo parallel arc: street race in «Солярис Apex» through Vista Heights & Golden Bridge!)
  private setupMission5(host: MissionHost): void {
    this.checkpoints = [
      { x: 265, z: -345, label: 'Бульвар Виста-Хайтс' },
      { x: 175, z: -245, label: 'Спуск к Неон-Драйв' },
      { x: 245, z: -35, label: 'Казино Палас' },
      { x: 385, z: -140, label: 'Золотой Мост (Восток)' },
      { x: 505, z: -85, label: 'Остров Пальма-Кис' },
      { x: 245, z: 185, label: 'Бэйсайд-Марина' },
      { x: 70, z: -35, label: 'Финиш: Клуб Мираж' },
    ];
    this.checkpointIdx = 0;
    this.timer = 225;

    this.objectiveText = 'Выиграй заезд элиты на гиперкаре «Солярис Apex» (0 / 7)';
    this.subText = 'Shift — Нитро, Пробел — дрифт. Пройди все 7 маяков по новому городу!';

    host.spawnVehicle('supercar', LANDMARKS.vistaLookout.x, LANDMARKS.vistaLookout.z + 18, Math.PI / 2, 'mission_ally', 0x05d9e8);
    this.chaseVehicles.push(host.spawnVehicle('sports', 260, -340, Math.PI / 2, 'syndicate_chase', 0xff2a6d));

    host.queueDialogue([
      {
        speaker: 'elena',
        speakerName: 'Елена Вега',
        role: 'Виста-Хайтс',
        text: '«Солярис Apex» подан к обзорной площадке! Покажи богачам с холмов и мосту Пальма-Кис, кто король дорог Санта-Веры!',
        duration: 5.4,
        isPhone: true,
      },
    ]);
  }

  // M6: АРХИВ СТАЛЬ-СИТИ (Viki rescues framed ex-detective Danny Kovacs in Steel City → UNLOCKS ДЭННИ!)
  private setupMission6(host: MissionHost): void {
    this.objectiveText = 'Проберись в Сталь-Сити, собери 3 кейса архива и вытащи Дэнни Ковача (0 / 3)';
    this.subText = 'Вики получила сигнал SOS от бывшего детектива в промзоне на западе';
    host.unlockWeapon('smg', 180);
    host.grantArmor(80);

    const files = [
      { x: -570, z: -20 },
      { x: -555, z: 65 },
      { x: -610, z: 25 },
    ];
    for (const f of files) {
      this.missionPickups.push(host.spawnPickup('mission_stash', f.x, f.z, 700, 'm6'));
      this.missionActors.push(
        host.spawnActor('syndicate', f.x - 5, f.z + 4, 'pistol', 65, 'm6'),
        host.spawnActor('syndicate', f.x + 5, f.z - 4, 'smg', 70, 'm6')
      );
    }
    host.spawnPickup('health', -575, 25, 65, 'm6');
    host.spawnPickup('armor', -540, 20, 65, 'm6');

    host.queueDialogue([
      {
        speaker: 'danny',
        speakerName: 'Дэнни «Кэш» Ковач',
        role: 'Сигнал SOS • Сталь-Сити',
        text: 'Если это ты, хакер из Чайнатауна — я зажат в промзоне Сталь-Сити! Наёмники «Эклипса» охотятся за моим архивом Громова. Помоги вырваться!',
        duration: 5.8,
        isPhone: true,
      },
    ]);
  }

  // =========================================================
  // ACT III: ALL 3 PROTAGONISTS — THREE BRAIDED PARALLEL FRONTS (M7–M11)
  // =========================================================

  // M7: ВОЗВРАЩЕНИЕ КОВАЧА (Danny's debut in Canyon Speedway with 6x6 Monster Truck «Голиаф 6x6»!)
  private setupMission7(host: MissionHost): void {
    this.objectiveText = 'Разгроми блокпост Громова в Каньон-Спидвей и забери 3 ящика досье (0 / 3)';
    this.subText = 'Дебют Дэнни! Монстр-трак «Голиаф 6x6» и автомат «АК-77» готовы к бою!';
    host.unlockWeapon('rifle', 180);
    host.grantArmor(100);

    host.spawnVehicle('monster', LANDMARKS.dannyBunker.x + 14, LANDMARKS.dannyBunker.z + 12, -Math.PI / 2, 'mission_ally', 0x14532d);

    const boxes = [
      { x: LANDMARKS.canyonSpeedway.x - 54, z: LANDMARKS.canyonSpeedway.z + 32 },
      { x: LANDMARKS.canyonSpeedway.x, z: LANDMARKS.canyonSpeedway.z - 52 },
      { x: LANDMARKS.canyonSpeedway.x + 48, z: LANDMARKS.canyonSpeedway.z + 12 },
    ];
    for (const b of boxes) {
      this.missionPickups.push(host.spawnPickup('mission_stash', b.x, b.z, 850, 'm7'));
      this.missionActors.push(
        host.spawnActor('syndicate', b.x - 6, b.z + 4, 'smg', 75, 'm7'),
        host.spawnActor('syndicate', b.x + 6, b.z - 4, 'rifle', 80, 'm7')
      );
    }
    host.spawnPickup('health', LANDMARKS.canyonSpeedway.x, LANDMARKS.canyonSpeedway.z, 75, 'm7');
    host.spawnPickup('armor', LANDMARKS.canyonSpeedway.x + 12, LANDMARKS.canyonSpeedway.z, 75, 'm7');

    host.queueDialogue([
      {
        speaker: 'danny',
        speakerName: 'Дэнни «Кэш» Ковач',
        role: 'Каньон-Спидвей',
        text: 'Спасибо за спасение, Вики. Теперь моя очередь свести счёты с Громовым на Складе-13! «Голиаф 6x6» прогрет — едем забирать моё имя обратно!',
        duration: 5.8,
      },
    ]);
  }

  // M8: ДОЛГ БЭЙСАЙДА (Mateo defends Dima's Garage + intercepts syndicate commander SUV!)
  private setupMission8(host: MissionHost): void {
    this.objectiveText = 'Отрази штурм синдиката на Гараж Димы (осталось 4)';
    this.subText = 'Защити мастерскую в Морро-Сол, затем перехвати их командира';
    host.grantArmor(100);

    const ambushes = [
      { x: -38, z: 86, w: 'pistol' as WeaponId },
      { x: -72, z: 105, w: 'smg' as WeaponId },
      { x: -42, z: 66, w: 'smg' as WeaponId },
      { x: -64, z: 105, w: 'rifle' as WeaponId },
    ];
    for (const a of ambushes) {
      this.missionActors.push(host.spawnActor('syndicate', a.x, a.z, a.w, 72, 'm8'));
    }
    host.spawnVehicle('muscle', -46, 95, Math.PI / 2, 'mission_ally', 0xdc2626);
    host.spawnPickup('health', -66, 76, 75, 'm8');
    host.spawnPickup('armor', -52, 76, 75, 'm8');
  }

  // M9: ПРИЗРАК В СЕТИ (Viki steals armored van in pouring rain -> Pay'n'Spray -> Garage!)
  private setupMission9(host: MissionHost): void {
    host.setWeather('rain');
    this.objectiveText = 'Под ливнем угони бронефургон инкассации со штрафстоянки Громова';
    this.subText = 'Мокрые улицы скользкие! Обезвредь охрану и садись в фургон «Гром»';

    this.targetVehicle = host.spawnVehicle(
      'van',
      LANDMARKS.policeImpoundVan.x,
      LANDMARKS.policeImpoundVan.z,
      0,
      'mission_target',
      0x1e3a5f
    );
    this.missionActors.push(
      host.spawnActor('police', -82, 16, 'pistol', 65, 'm9'),
      host.spawnActor('police', -58, 16, 'pistol', 65, 'm9'),
      host.spawnActor('police', -70, 4, 'smg', 75, 'm9')
    );
    host.spawnPickup('armor', -70, 29, 75, 'm9');
    host.spawnPickup('health', -56, 30, 60, 'm9');
  }

  // M10: КАНЬОН БЕЗ ПРАВИЛ (Danny sabotages 4 Eclipse radar relay stations across Airport SVX & San Valley!)
  private setupMission10(host: MissionHost): void {
    this.objectiveText = 'Уничтожь 4 радиолокационных узла «Эклипса» у Аэропорта SVX (0 / 4)';
    this.subText = 'Стреляй по красным топливным блокам у антенн или тарань их на «Голиафе»!';
    host.unlockWeapon('rifle', 200);
    host.grantArmor(100);

    host.spawnVehicle('monster', -340, -24, 0, 'mission_ally', 0x1e293b);

    const relays = [
      { x: -375, z: -85 },
      { x: -355, z: 75 },
      { x: -425, z: 12 },
      { x: -295, z: -155 },
    ];
    for (const r of relays) {
      this.missionProps.push(host.spawnExplosive(r.x, r.z, 'cargo_depot', 'm10'));
      this.missionActors.push(
        host.spawnActor('syndicate', r.x - 6, r.z + 5, 'smg', 70, 'm10'),
        host.spawnActor('syndicate', r.x + 6, r.z - 5, 'rifle', 75, 'm10')
      );
    }
    host.spawnPickup('health', -350, -10, 75, 'm10');
    host.spawnPickup('armor', -360, 20, 75, 'm10');
  }

  // M11: ОСОБНЯК НА ВИСТА-ХАЙТС (Viki + Mateo crossover: assault financier villa -> steal biometric master-key!)
  private setupMission11(host: MissionHost): void {
    this.objectiveText = 'Штурмуй виллу финансиста на Виста-Хайтс и забери биометрический ключ!';
    this.subText = 'Матео прикрывает отход — ликвидируй охрану у бассейна и забери ключ';
    host.grantArmor(100);

    const vx = LANDMARKS.vistaVilla.x;
    const vz = LANDMARKS.vistaVilla.z;
    host.spawnVehicle('supercar', LANDMARKS.vistaLookout.x + 14, LANDMARKS.vistaLookout.z + 10, 0, 'mission_ally', 0xa855f7);

    this.missionPickups.push(host.spawnPickup('mission_stash', vx, vz + 16, 1500, 'm11_key'));
    this.missionActors.push(
      host.spawnActor('syndicate', vx - 10, vz + 14, 'smg', 75, 'm11'),
      host.spawnActor('syndicate', vx + 10, vz + 14, 'rifle', 80, 'm11'),
      host.spawnActor('syndicate', vx - 4, vz + 24, 'smg', 75, 'm11'),
      host.spawnActor('syndicate', vx + 5, vz + 24, 'rifle', 85, 'm11')
    );
    host.spawnPickup('health', vx - 18, vz + 20, 75, 'm11');
    host.spawnPickup('armor', vx + 18, vz + 20, 75, 'm11');
  }

  // =========================================================
  // ACT IV: ОПЕРАЦИЯ «ЭКЛИПС» — CONVERGENCE & FINALE (M12–M15)
  // =========================================================

  // M12: ТЯЖЁЛЫЙ АРСЕНАЛ ФОРТ-ВЕРЫ (Danny raids Fort Vera Harbor, destroys 4 depots & unlocks grenades!)
  private setupMission12(host: MissionHost): void {
    this.objectiveText = 'Уничтожь 4 склада боеприпасов в Гавани Форт-Вера (0 / 4)';
    this.subText = 'Открыты гранаты «РГД-7» [слот 5]! Отрежь снабжение синдиката на южном острове';
    host.unlockWeapon('grenade', 10);
    host.unlockWeapon('rifle', 220);
    host.grantArmor(100);

    const depots = [
      { x: -65, z: 438 },
      { x: 18, z: 452 },
      { x: 96, z: 444 },
      { x: -125, z: 462 },
    ];
    for (const d of depots) {
      this.missionProps.push(host.spawnExplosive(d.x, d.z, 'cargo_depot', 'm12'));
      this.missionActors.push(
        host.spawnActor('syndicate', d.x - 6, d.z - 5, 'smg', 75, 'm12'),
        host.spawnActor('syndicate', d.x + 6, d.z + 5, 'rifle', 80, 'm12')
      );
    }
    host.spawnPickup('health', -15, 425, 80, 'm12');
    host.spawnPickup('armor', 35, 425, 80, 'm12');
    host.spawnPickup('ammo', 0, 432, 1, 'm12');
  }

  // M13: БЛЭКАУТ САНТА-ВЕРЫ (Viki's timed storm blackout of 3 Aegis power nodes!)
  private setupMission13(host: MissionHost): void {
    host.setWeather('storm');
    this.checkpoints = [
      { x: 0, z: -42, label: 'Энергоузел 1: Торре-Веритас' },
      { x: 105, z: -35, label: 'Энергоузел 2: Неон-Драйв' },
      { x: -70, z: -120, label: 'Энергоузел 3: Щит Банка' },
    ];
    this.checkpointIdx = 0;
    this.holdProgress = 0;
    this.holdTarget = 5.0;
    this.timer = 190;

    this.objectiveText = 'Под грозой перегрузи энергоузел у Торре-Веритас (1 / 3)';
    this.subText = 'Успей обрушить защиту «Эгиды» до таймера — берегись патрулей!';
    host.spawnVehicle('moto', 70, -35, -Math.PI / 2, 'mission_ally', 0x05d9e8);
    host.grantArmor(100);
  }

  // M14: ОГРАБЛЕНИЕ «САНТА-ВЕРА ФЕДЕРАЛ» (All 3 heroes converge! Defend Bank 20s -> grab Vault #01 -> escape to Danny's Bunker!)
  private setupMission14(host: MissionHost): void {
    this.holdProgress = 0;
    this.holdTarget = 20.0;
    this.waveSpawned = false;

    this.objectiveText = 'Все трое на позиции! Подойди ко входу в Главный Банк';
    this.subText = 'Матео держит периметр, Вики взламывает сейф, Дэнни на бронетраке отхода!';

    host.unlockWeapon('rifle', 220);
    host.unlockWeapon('grenade', 8);
    host.grantArmor(100);
    host.spawnVehicle('monster', -54, -105, Math.PI, 'mission_ally', 0x111827);
    host.spawnPickup('health', -84, -118, 75, 'm14');
    host.spawnPickup('armor', -56, -118, 100, 'm14');
  }

  // M15 (GRAND FINALE): РАССВЕТ НАД САНТА-ВЕРОЙ (Hurricane showdown vs Victor Krass!)
  private setupMission15(host: MissionHost): void {
    host.setWeather('storm');
    this.objectiveText = 'ФИНАЛ: В ураган перехвати броневик Виктора Красса «Цербер V12»!';
    this.subText = 'Красс бежит от Торре-Веритас к вертолёту в Порту — остановите его втроём!';

    host.spawnVehicle('supercar', 12, -42, 0, 'mission_ally', 0xfacc15);
    host.grantArmor(100);
    host.unlockWeapon('rifle', 250);
    host.unlockWeapon('grenade', 10);

    this.targetVehicle = host.spawnVehicle('boss', 35, -35, 0, 'boss', 0x0b0b12);
    this.targetVehicle.locked = true;
    this.targetVehicle.hp = 520;
    this.targetVehicle.maxHp = 520;
    this.targetVehicle.waypoints = [
      { x: 35, z: 35 },
      { x: 105, z: 35 },
      { x: 175, z: 35 },
      { x: 245, z: 175 },
      { x: 175, z: 245 },
      { x: 105, z: 245 },
      { x: 95, z: 282 },
    ];

    this.chaseVehicles.push(
      host.spawnVehicle('suv', 35, -48, 0, 'syndicate_chase', 0x18181b),
      host.spawnVehicle('muscle', 48, -35, 0, 'syndicate_chase', 0x7f1d1d)
    );
    host.spawnPickup('health', 72, 280, 100, 'm15');
    host.spawnPickup('armor', 118, 280, 100, 'm15');
  }

  /** Co-Op aware distance check: returns distance from the CLOSEST player (Host or any online teammate!) */
  private distToAnyPlayer(host: MissionHost, x: number, z: number): number {
    let best = Math.hypot(host.playerX - x, host.playerZ - z);
    const coop = host.getCoopPlayers?.();
    if (coop && coop.length > 1) {
      for (const p of coop) {
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < best) best = d;
      }
    }
    return best;
  }

  // ==========================================
  // UPDATE LOOP
  // ==========================================
  public update(dt: number, host: MissionHost): void {
    if (!this.activeMission) return;

    if (this.timer !== null) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = 0;
        const m = this.activeMission;
        this.abortMission(host);
        host.onMissionFailed(`Время вышло в миссии «${m.title}»!`);
        return;
      }
    }

    switch (this.activeMission.id) {
      case 1:
        this.updateMission1(host);
        break;
      case 2:
        this.updateMission2(host);
        break;
      case 3:
        this.updateMission3(host);
        break;
      case 4:
        this.updateMission4(dt, host);
        break;
      case 5:
        this.updateMission5(host);
        break;
      case 6:
        this.updateMission6(host);
        break;
      case 7:
        this.updateMission7(host);
        break;
      case 8:
        this.updateMission8(host);
        break;
      case 9:
        this.updateMission9(host);
        break;
      case 10:
        this.updateMission10(host);
        break;
      case 11:
        this.updateMission11(host);
        break;
      case 12:
        this.updateMission12(host);
        break;
      case 13:
        this.updateMission13(dt, host);
        break;
      case 14:
        this.updateMission14(dt, host);
        break;
      case 15:
        this.updateMission15(host);
        break;
      case 16:
        this.updateMission16(host);
        break;
      case 17:
        this.updateMission17(host);
        break;
      case 18:
        this.updateMission18(host);
        break;
      case 19:
        this.updateMission19(host);
        break;
      case 20:
        this.updateMission20(host);
        break;
      case 21:
        this.updateMission21(host);
        break;
    }
  }

  // --- M1 UPDATE ---
  private updateMission1(host: MissionHost): void {
    const car = this.targetVehicle;
    if (this.stage === 0) {
      if (car && !car.destroyed && host.playerVehicle !== car) {
        this.markers = [{ x: car.x, z: car.z, radius: 3.5, color: 0xfacc15, type: 'vehicle', label: 'Валькирия V8' }];
        return;
      }
      this.markers = [{ x: LANDMARKS.baysideMarina.x, z: LANDMARKS.baysideMarina.z, radius: 6.0, color: 0x06b6d4, type: 'goto', label: 'Бэйсайд-Марина' }];
      if (this.distToAnyPlayer(host, LANDMARKS.baysideMarina.x, LANDMARKS.baysideMarina.z) < 12.0) {
        this.stage = 1;
        host.playCheckpointSound();
        this.objectiveText = 'Забери конверт с оплатой у пляжного кафе «Тропикана»';
        this.subText = 'Машина доставлена! Следуй на север вдоль пляжа Сол-Бич';
        host.queueDialogue([
          {
            speaker: 'mateo',
            speakerName: 'Матео «Тигр» Дуарте',
            role: 'Бэйсайд-Марина',
            text: 'Яхты, неон, дорогие виллы... а в гараже Димы уже ходят коллекторы «Эклипса». Заберу оплату на Сол-Бич.',
            duration: 4.8,
          },
        ]);
      }
    } else if (this.stage === 1) {
      this.markers = [{ x: LANDMARKS.beachCafe.x, z: LANDMARKS.beachCafe.z, radius: 5.0, color: 0xfacc15, type: 'goto', label: 'Кафе Тропикана' }];
      if (this.distToAnyPlayer(host, LANDMARKS.beachCafe.x, LANDMARKS.beachCafe.z) < 9.5) {
        this.stage = 2;
        host.playCheckpointSound();
        this.objectiveText = 'Отвези оплату обратно в Гараж Димы в Морро-Сол';
        this.subText = 'Жёлтый маяк на юго-западе центра';
      }
    } else {
      this.markers = [{ x: LANDMARKS.garageSpawn.x, z: LANDMARKS.garageSpawn.z, radius: 5.5, color: 0x4ade80, type: 'goto', label: 'Гараж Димы' }];
      if (this.distToAnyPlayer(host, LANDMARKS.garageSpawn.x, LANDMARKS.garageSpawn.z) < 9.5) {
        this.completeActiveMission(host);
      }
    }
  }

  // --- M2 UPDATE ---
  private updateMission2(host: MissionHost): void {
    const disk = this.missionPickups[0];
    if (this.stage === 0) {
      if (disk && !disk.collected) {
        this.markers = [{ x: disk.x, z: disk.z, radius: 2.8, color: 0xf43f5e, type: 'pickup', label: 'Шифр-диск' }];
      } else {
        this.stage = 1;
        host.setWantedLevel(1);
        host.playCheckpointSound();
        this.objectiveText = 'Доставь шифр-диск в штаб хакера в Неон-Чайнатауне!';
        this.subText = 'Прорвись к голубому маяку на северо-западе квартала';
        host.queueDialogue([
          {
            speaker: 'viki',
            speakerName: 'Неизвестный голос (Вики)',
            role: 'Шифрованный канал',
            text: 'Отлично, парень! Диск у тебя — тащи его к моей вышке на углу Чайнатауна, пока люди «Эклипса» не накрыли частоту!',
            duration: 5.0,
            isPhone: true,
          },
        ]);
      }
    } else {
      this.markers = [{ x: LANDMARKS.vikiHideout.x, z: LANDMARKS.vikiHideout.z, radius: 5.5, color: 0x05d9e8, type: 'goto', label: 'Штаб Вики' }];
      if (this.distToAnyPlayer(host, LANDMARKS.vikiHideout.x, LANDMARKS.vikiHideout.z) < 9.5) {
        host.setWantedLevel(0);
        this.completeActiveMission(host);
      }
    }
  }

  // --- M3 UPDATE (UNLOCKS ВИКИ!) ---
  private updateMission3(host: MissionHost): void {
    const srv = this.missionPickups[0];
    if (this.stage === 0) {
      if (srv && !srv.collected) {
        this.markers = [{ x: srv.x, z: srv.z, radius: 3.0, color: 0xfacc15, type: 'pickup', label: 'Сервер Вики' }];
      } else {
        this.stage = 1;
        host.setWantedLevel(2);
        host.playCheckpointSound();
        this.chaseVehicles.push(host.spawnVehicle('suv', 42, 245, -Math.PI / 2, 'syndicate_chase', 0x18181b));
        this.objectiveText = 'Сервер отбит! Прорвись с Вики в её штаб в Неон-Чайнатауне!';
        this.subText = 'Уходи от погони к голубому маяку Чайнатауна';
        host.queueDialogue([
          {
            speaker: 'viki',
            speakerName: 'Виктория «Вики» Лоренц',
            role: 'В машине с Матео',
            text: 'Ты реально вытащил мой сервер из-под носа «Эклипса»! Гони в Чайнатаун — теперь мы работаем в паре!',
            duration: 5.2,
          },
        ]);
      }
    } else {
      this.markers = [{ x: LANDMARKS.vikiHideout.x, z: LANDMARKS.vikiHideout.z, radius: 6.0, color: 0x05d9e8, type: 'goto', label: 'Штаб Вики' }];
      if (this.distToAnyPlayer(host, LANDMARKS.vikiHideout.x, LANDMARKS.vikiHideout.z) < 10.5) {
        host.setWantedLevel(0);
        host.unlockWeapon('smg', 160);
        this.completeActiveMission(host);
      }
    }
  }

  // --- M4 UPDATE (VIKI DEBUT: 3 AEGIS NODES) ---
  private updateMission4(dt: number, host: MissionHost): void {
    if (this.stage === 0) {
      const cp = this.checkpoints[this.checkpointIdx];
      this.markers = [{ x: cp.x, z: cp.z, radius: 5.5, color: 0x05d9e8, type: 'checkpoint', label: cp.label }];
      if (this.distToAnyPlayer(host, cp.x, cp.z) < 11.0) {
        this.holdProgress += dt;
        const pct = Math.min(100, Math.round((this.holdProgress / this.holdTarget) * 100));
        this.objectiveText = `Взлом сети «Эгида» (${cp.label}): ${pct}%`;
        this.subText = 'Вики скачивает зашифрованные маршруты — удерживай позицию...';
        if (this.holdProgress >= this.holdTarget) {
          this.holdProgress = 0;
          this.checkpointIdx++;
          host.playCheckpointSound();
          if (this.checkpointIdx >= this.checkpoints.length) {
            this.stage = 1;
            this.objectiveText = 'Все 3 узла взломаны! Вернись в штаб Чайнатауна';
            this.subText = 'Найдено секретное досье на пропавшего экс-агента Дэнни Ковача!';
            host.queueDialogue([
              {
                speaker: 'viki',
                speakerName: 'Виктория «Вики» Лоренц',
                role: 'Сеть «Эгида»',
                text: 'Есть! Красс и инспектор Громов подставили бывшего детектива Дэнни Ковача — он прячется где-то в Сталь-Сити. Еду в штаб!',
                duration: 5.5,
              },
            ]);
          } else {
            const next = this.checkpoints[this.checkpointIdx];
            this.objectiveText = `Взломай узел (${next.label}) (${this.checkpointIdx + 1} / 3)`;
          }
        }
      } else {
        this.holdProgress = Math.max(0, this.holdProgress - dt * 0.4);
      }
    } else {
      this.markers = [{ x: LANDMARKS.vikiHideout.x, z: LANDMARKS.vikiHideout.z, radius: 5.5, color: 0x05d9e8, type: 'goto', label: 'Штаб Вики' }];
      if (this.distToAnyPlayer(host, LANDMARKS.vikiHideout.x, LANDMARKS.vikiHideout.z) < 9.5) {
        this.completeActiveMission(host);
      }
    }
  }

  // --- M5 UPDATE (MATEO PARALLEL ARC: VISTA HEIGHTS & GOLDEN BRIDGE RACE) ---
  private updateMission5(host: MissionHost): void {
    const cp = this.checkpoints[this.checkpointIdx];
    this.objectiveText = `Заезд Виста-Хайтс (${this.checkpointIdx} / ${this.checkpoints.length}) — ${cp.label ?? ''}`;
    this.markers = [{ x: cp.x, z: cp.z, radius: 7.0, color: 0xfacc15, type: 'checkpoint', label: cp.label }];

    if (this.distToAnyPlayer(host, cp.x, cp.z) < 13.0) {
      host.playCheckpointSound();
      this.checkpointIdx++;
      if (this.timer !== null) this.timer += 14;
      if (this.checkpointIdx >= this.checkpoints.length) {
        this.completeActiveMission(host);
      }
    }
  }

  // --- M6 UPDATE (VIKI RESCUES DANNY → UNLOCKS ДЭННИ!) ---
  private updateMission6(host: MissionHost): void {
    const remaining = this.missionPickups.filter((p) => !p.collected);
    if (this.stage === 0) {
      const got = 3 - remaining.length;
      this.objectiveText = `Забери архив Дэнни в промзоне Сталь-Сити (${got} / 3)`;
      this.markers = remaining.map((p) => ({ x: p.x, z: p.z, radius: 2.8, color: 0xfacc15, type: 'pickup', label: 'Архив' }));
      if (remaining.length === 0) {
        this.stage = 1;
        host.setWantedLevel(2);
        host.playCheckpointSound();
        this.objectiveText = 'Вывези Дэнни Ковача на север — в его Бункер в Каньон-Спидвей!';
        this.subText = 'Езжай по северной трассе к жёлтому маяку Склада-13';
        host.queueDialogue([
          {
            speaker: 'danny',
            speakerName: 'Дэнни «Кэш» Ковач',
            role: 'Спасён Вики',
            text: 'Я твой должник, Вики! Гони на север в Каньон-Спидвей, у меня там бункер и старые стволы — пора объединиться с твоим гонщиком!',
            duration: 5.5,
          },
        ]);
      }
    } else {
      this.markers = [{ x: LANDMARKS.dannyBunker.x, z: LANDMARKS.dannyBunker.z - 14, radius: 6.5, color: 0xfacc15, type: 'goto', label: 'Бункер Дэнни' }];
      if (this.distToAnyPlayer(host, LANDMARKS.dannyBunker.x, LANDMARKS.dannyBunker.z - 14) < 11.5) {
        host.setWantedLevel(0);
        host.unlockWeapon('rifle', 160);
        this.completeActiveMission(host);
      }
    }
  }

  // --- M7 UPDATE (DANNY DEBUT IN CANYON SPEEDWAY!) ---
  private updateMission7(host: MissionHost): void {
    const remaining = this.missionPickups.filter((p) => !p.collected);
    if (this.stage === 0) {
      const got = 3 - remaining.length;
      this.objectiveText = `Забери 3 ящика досье на Складе-13 в Каньон-Спидвей (${got} / 3)`;
      this.markers = remaining.map((p) => ({ x: p.x, z: p.z, radius: 3.0, color: 0xfacc15, type: 'pickup', label: 'Досье' }));
      if (remaining.length === 0) {
        this.stage = 1;
        host.setWantedLevel(2);
        host.playCheckpointSound();
        this.objectiveText = 'Доставь улики обратно в Бункер Дэнни!';
        this.subText = 'Отрывайся от патрулей на бронетраке «Голиаф 6x6»';
      }
    } else {
      this.markers = [{ x: LANDMARKS.dannyBunker.x, z: LANDMARKS.dannyBunker.z - 14, radius: 6.0, color: 0x4ade80, type: 'goto', label: 'Бункер Дэнни' }];
      if (this.distToAnyPlayer(host, LANDMARKS.dannyBunker.x, LANDMARKS.dannyBunker.z - 14) < 11.0) {
        host.setWantedLevel(0);
        this.completeActiveMission(host);
      }
    }
  }

  // --- M8 UPDATE (MATEO GARAGE DEFENSE + COMMANDER CHASE) ---
  private updateMission8(host: MissionHost): void {
    if (this.stage === 0) {
      const alive = this.missionActors.filter((a) => a.alive);
      this.objectiveText = `Отрази штурм на Гараж Димы (осталось ${alive.length})`;
      this.markers = alive.map((a) => ({ x: a.x, z: a.z, radius: 2.2, color: 0xef4444, type: 'target' }));
      if (alive.length === 0) {
        this.stage = 1;
        host.playCheckpointSound();
        this.targetVehicle = host.spawnVehicle('suv', 35, 105, Math.PI / 2, 'boss', 0x18181b);
        this.targetVehicle.locked = true;
        this.targetVehicle.hp = 270;
        this.targetVehicle.maxHp = 270;
        this.targetVehicle.waypoints = [
          { x: 175, z: 105 },
          { x: 245, z: 175 },
          { x: 175, z: 245 },
          { x: 35, z: 175 },
        ];
        this.objectiveText = 'Перехвати и уничтожь джип главаря у Бэйсайд-Марины!';
        this.subText = 'Тарань или расстреляй его, чтобы забрать план конвоев Красса!';
      }
    } else {
      const suv = this.targetVehicle;
      if (!suv) return;
      this.markers = [{ x: suv.x, z: suv.z, radius: 4.2, color: 0xef4444, type: 'target', label: 'Командир Эклипса' }];
      if (suv.destroyed) {
        this.completeActiveMission(host);
      }
    }
  }

  // --- M9 UPDATE (VIKI NIGHT RAIN VAN HEIST) ---
  private updateMission9(host: MissionHost): void {
    const van = this.targetVehicle;
    if (!van || van.destroyed) {
      this.abortMission(host);
      host.onMissionFailed('Бронефургон инкассации был уничтожен!');
      return;
    }

    if (this.stage === 0) {
      this.markers = [{ x: van.x, z: van.z, radius: 4.0, color: 0x38bdf8, type: 'vehicle', label: 'Бронефургон' }];
      if (host.playerVehicle === van) {
        this.stage = 1;
        host.setWantedLevel(2);
        host.playCheckpointSound();
        host.queueDialogue([
          {
            speaker: 'gromov',
            speakerName: 'Инспектор Громов',
            role: 'Экстренный перехват',
            text: 'Тревога! Из-под дождя угнали инкассаторский броневик! Блокировать все мосты!',
            duration: 4.8,
            isPhone: true,
          },
        ]);
      }
    } else {
      if (host.playerVehicle !== van) {
        this.objectiveText = 'Вернись за руль бронефургона!';
        this.markers = [{ x: van.x, z: van.z, radius: 4.0, color: 0x38bdf8, type: 'vehicle' }];
        return;
      }
      if (host.wantedLevel > 0) {
        this.objectiveText = 'Сбрось погоню ★★ в «Перекраске» у Гаража Димы!';
        this.subText = 'Заедь под голубой навес «Перекраска» в Морро-Сол';
        this.markers = [{ x: LANDMARKS.payNSpray.x, z: LANDMARKS.payNSpray.z, radius: 4.8, color: 0x22d3ee, type: 'goto', label: 'Перекраска' }];
      } else {
        this.objectiveText = 'Погоня сброшена! Загони фургон в Гараж Димы';
        this.markers = [{ x: LANDMARKS.garageSpawn.x, z: LANDMARKS.garageSpawn.z, radius: 5.5, color: 0xfacc15, type: 'goto', label: 'Гараж Димы' }];
        if (Math.hypot(van.x - LANDMARKS.garageSpawn.x, van.z - LANDMARKS.garageSpawn.z) < 10.0) {
          this.completeActiveMission(host);
        }
      }
    }
  }

  // --- M10 UPDATE (DANNY AIRPORT RADAR SABOTAGE) ---
  private updateMission10(host: MissionHost): void {
    const alive = this.missionProps.filter((p) => !p.destroyed);
    const done = this.missionProps.length - alive.length;
    this.objectiveText = `Уничтожь ретрансляторы «Эклипса» у Аэропорта SVX (${done} / ${this.missionProps.length})`;
    this.markers = alive.map((p) => ({ x: p.x, z: p.z, radius: 3.5, color: 0xef4444, type: 'target', label: 'Ретранслятор' }));
    if (alive.length === 0) {
      this.completeActiveMission(host);
    }
  }

  // --- M11 UPDATE (VIKI + MATEO VISTA HEIGHTS MANSION HEIST) ---
  private updateMission11(host: MissionHost): void {
    const key = this.missionPickups[0];
    if (this.stage === 0) {
      if (key && !key.collected) {
        this.markers = [{ x: key.x, z: key.z, radius: 3.0, color: 0xa855f7, type: 'pickup', label: 'Мастер-ключ' }];
      } else {
        this.stage = 1;
        host.setWantedLevel(2);
        host.playCheckpointSound();
        this.objectiveText = 'Биометрический ключ добыт! Уходи в штаб Чайнатауна!';
        this.subText = 'Матео на гиперкаре ждёт на подъезде — уходи с холмов Виста-Хайтс';
      }
    } else {
      this.markers = [{ x: LANDMARKS.vikiHideout.x, z: LANDMARKS.vikiHideout.z, radius: 6.0, color: 0x05d9e8, type: 'goto', label: 'Штаб Вики' }];
      if (this.distToAnyPlayer(host, LANDMARKS.vikiHideout.x, LANDMARKS.vikiHideout.z) < 10.5) {
        host.setWantedLevel(0);
        this.completeActiveMission(host);
      }
    }
  }

  // --- M12 UPDATE (DANNY FORT VERA HARBOR ARSENAL RAID) ---
  private updateMission12(host: MissionHost): void {
    const alive = this.missionProps.filter((p) => !p.destroyed);
    const done = this.missionProps.length - alive.length;
    this.objectiveText = `Уничтожь склады Форт-Веры (${done} / ${this.missionProps.length})`;
    this.subText = 'Гранаты «РГД-7» [слот 5] сносят контейнеры с одного броска!';
    this.markers = alive.map((p) => ({ x: p.x, z: p.z, radius: 3.6, color: 0xef4444, type: 'target', label: 'Арсенал' }));
    if (alive.length === 0) {
      host.unlockWeapon('grenade', 12);
      host.grantArmor(100);
      this.completeActiveMission(host);
    }
  }

  // --- M13 UPDATE (VIKI TIMED STORM BLACKOUT) ---
  private updateMission13(dt: number, host: MissionHost): void {
    const cp = this.checkpoints[this.checkpointIdx];
    this.markers = [{ x: cp.x, z: cp.z, radius: 5.5, color: 0x05d9e8, type: 'checkpoint', label: cp.label }];
    if (this.distToAnyPlayer(host, cp.x, cp.z) < 11.5) {
      this.holdProgress += dt;
      const pct = Math.min(100, Math.round((this.holdProgress / this.holdTarget) * 100));
      this.objectiveText = `Перегрузка энергоузла (${cp.label}): ${pct}%`;
      if (this.holdProgress >= this.holdTarget) {
        this.holdProgress = 0;
        this.checkpointIdx++;
        host.playCheckpointSound();
        host.setWantedLevel(Math.min(3, this.checkpointIdx));
        if (this.checkpointIdx >= this.checkpoints.length) {
          host.setWantedLevel(0);
          host.queueDialogue([
            {
              speaker: 'viki',
              speakerName: 'Виктория «Вики» Лоренц',
              role: 'Общий канал команды',
              text: 'БЛЭКАУТ! Защита «Эгиды» легла! Матео, Дэнни — встречаемся у входа в «Санта-Вера Федерал», берём главный сейф!',
              duration: 5.5,
              isPhone: true,
            },
          ]);
          this.completeActiveMission(host);
        } else {
          const next = this.checkpoints[this.checkpointIdx];
          this.objectiveText = `Перегрузи энергоузел (${next.label}) (${this.checkpointIdx + 1} / 3)`;
        }
      }
    } else {
      this.holdProgress = Math.max(0, this.holdProgress - dt * 0.35);
    }
  }

  // --- M14 UPDATE (ALL 3 HEROES CONVERGENCE BANK HEIST!) ---
  private updateMission14(dt: number, host: MissionHost): void {
    const bx = LANDMARKS.bank.x;
    const bz = LANDMARKS.bank.z;

    if (this.stage === 0) {
      this.markers = [{ x: bx, z: bz, radius: 5.5, color: 0xa3e635, type: 'goto', label: 'Главный Банк' }];
      if (this.distToAnyPlayer(host, bx, bz) < 9.0) {
        this.stage = 1;
        host.setWantedLevel(3);
        host.playCheckpointSound();
        this.missionActors.push(
          host.spawnActor('police', bx - 14, bz + 14, 'smg', 70, 'm14'),
          host.spawnActor('police', bx + 14, bz + 14, 'smg', 70, 'm14'),
          host.spawnActor('syndicate', bx, bz + 18, 'rifle', 80, 'm14')
        );
        host.queueDialogue([
          {
            speaker: 'viki',
            speakerName: 'Виктория «Вики» Лоренц',
            role: 'Взлом Ячейки №01',
            text: 'Мастер-ключ подошёл! Матео, Дэнни — держите колонны 20 секунд, пока я забираю чёрную кассу Красса!',
            duration: 5.2,
            isPhone: true,
          },
        ]);
      }
    } else if (this.stage === 1) {
      this.markers = [{ x: bx, z: bz, radius: 9.5, color: 0xfacc15, type: 'goto', label: 'Оборона Банка' }];
      if (this.distToAnyPlayer(host, bx, bz) < 24) {
        this.holdProgress += dt;
      }
      const left = Math.max(0, Math.ceil(this.holdTarget - this.holdProgress));
      this.objectiveText = `Прикрывай Вики и Дэнни у Банка! До открытия сейфа: ${left} сек`;
      if (!this.waveSpawned && this.holdProgress > 10) {
        this.waveSpawned = true;
        this.missionActors.push(
          host.spawnActor('police', bx - 16, bz + 16, 'rifle', 75, 'm14'),
          host.spawnActor('syndicate', bx + 16, bz + 16, 'rifle', 85, 'm14')
        );
      }
      if (this.holdProgress >= this.holdTarget) {
        this.stage = 2;
        this.missionPickups.push(host.spawnPickup('mission_stash', bx, bz - 2, 3500, 'm14_vault'));
        host.playCheckpointSound();
        this.objectiveText = 'Забери золотой кейс из Ячейки №01!';
      }
    } else if (this.stage === 2) {
      const vault = this.missionPickups[0];
      if (vault && !vault.collected) {
        this.markers = [{ x: vault.x, z: vault.z, radius: 2.8, color: 0xfacc15, type: 'pickup', label: 'Чёрная касса' }];
      } else {
        this.stage = 3;
        host.playCheckpointSound();
        this.objectiveText = 'Прорвись с кейсом в Бункер Дэнни (Каньон-Спидвей)!';
        this.subText = 'Хватай бронетрак «Голиаф 6x6» и уходи на северо-запад!';
      }
    } else {
      this.markers = [{ x: LANDMARKS.dannyBunker.x, z: LANDMARKS.dannyBunker.z - 14, radius: 7.0, color: 0x4ade80, type: 'goto', label: 'Бункер Дэнни' }];
      if (this.distToAnyPlayer(host, LANDMARKS.dannyBunker.x, LANDMARKS.dannyBunker.z - 14) < 12.0) {
        host.setWantedLevel(0);
        this.completeActiveMission(host);
      }
    }
  }

  // --- M15 UPDATE (GRAND FINALE VS VICTOR KRASS!) ---
  private updateMission15(host: MissionHost): void {
    const bossCar = this.targetVehicle;

    if (this.stage === 0) {
      if (!bossCar) return;
      this.markers = [{ x: bossCar.x, z: bossCar.z, radius: 4.8, color: 0xef4444, type: 'target', label: 'Виктор Красс' }];

      const atHelipad = Math.hypot(bossCar.x - LANDMARKS.docksHelipad.x, bossCar.z - LANDMARKS.docksHelipad.z) < 26;
      const playerNearBoss = this.distToAnyPlayer(host, bossCar.x, bossCar.z) < 30;
      if (atHelipad && !bossCar.destroyed) {
        this.objectiveText = 'Красс у вертолёта! Добей броневик «Цербер V12»!';
      }
      if (bossCar.destroyed || (atHelipad && playerNearBoss && bossCar.hp < bossCar.maxHp * 0.85)) {
        this.stage = 1;
        bossCar.enableBossTurret(false);
        const diff = host.getDifficulty ? host.getDifficulty() : DIFFICULTY_CONFIGS.classic;
        const spawnX = bossCar.destroyed ? bossCar.x + 3.5 : LANDMARKS.docksHelipad.x - 8;
        const spawnZ = bossCar.destroyed ? bossCar.z + 3.5 : LANDMARKS.docksHelipad.z - 8;

        this.bossActor = host.spawnActor('boss', spawnX, spawnZ, 'rifle', diff.bossActorHp, 'm15_boss');
        this.missionActors.push(
          this.bossActor,
          host.spawnActor('syndicate', spawnX - 6, spawnZ + 4, 'smg', 105, 'm15'),
          host.spawnActor('syndicate', spawnX + 6, spawnZ - 4, 'rifle', 110, 'm15'),
          host.spawnActor('syndicate', spawnX + 2, spawnZ + 7, 'rifle', 105, 'm15')
        );
        if (diff.id === 'hard' || diff.id === 'expert') {
          this.missionActors.push(host.spawnActor('syndicate', spawnX - 5, spawnZ - 6, 'rifle', 115, 'm15'));
        }
        if (diff.id === 'expert') {
          this.missionActors.push(host.spawnActor('syndicate', spawnX + 8, spawnZ + 5, 'rifle', 120, 'm15'));
        }

        this.objectiveText = 'ЛИКВИДИРУЙ ВИКТОРА КРАССА!';
        this.subText = 'Финальная схватка сквозь ураган — Матео, Вики и Дэнни против главы «Эклипса»!';
        host.playCheckpointSound();
        host.queueDialogue([
          {
            speaker: 'krass',
            speakerName: 'Виктор Красс',
            role: 'Глава Синдиката «Эклипс»',
            text: 'Уличный гонщик, хакерша и списанный коп?! Вы думаете, сможете отобрать у меня Санта-Веру?!',
            duration: 5.2,
          },
        ]);
      }
    } else {
      if (!this.bossActor) return;
      this.markers = [{ x: this.bossActor.x, z: this.bossActor.z, radius: 3.0, color: 0xef4444, type: 'target', label: 'Виктор Красс' }];

      if (!this.bossActor.alive) {
        host.setWantedLevel(0);
        this.completeActiveMission(host);
      }
    }
  }

  private completeActiveMission(host: MissionHost): void {
    if (!this.activeMission) return;
    const finished = this.activeMission;
    const isFinal = finished.id === MISSIONS.length;
    this.completedMissions.add(finished.id);
    host.addCash(finished.rewardCash);

    // Progressive Character Unlock (M3 -> Viki, M6 -> Danny)!
    if (finished.unlocksProtagonist && host.unlockProtagonist) {
      host.unlockProtagonist(finished.unlocksProtagonist);
    }

    this.activeMission = null;
    this.stage = 0;
    this.timer = null;
    this.objectiveText = '';
    this.subText = '';
    this.markers = [];
    this.targetVehicle = null;
    this.bossActor = null;
    host.clearMissionEntities();
    host.onMissionComplete(finished, isFinal);
  }

  public getHudState(): MissionHudState {
    let bossName: string | null = null;
    let bossHpRatio: number | null = null;

    if (this.activeMission?.id === 15) {
      if (this.stage === 0 && this.targetVehicle && !this.targetVehicle.destroyed) {
        bossName = 'БРОНЕВИК КРАССА «ЦЕРБЕР V12»';
        bossHpRatio = this.targetVehicle.hp / this.targetVehicle.maxHp;
      } else if (this.stage === 1 && this.bossActor && this.bossActor.alive) {
        bossName = 'ВИКТОР КРАСС — ГЛАВА СИНДИКАТА';
        bossHpRatio = this.bossActor.hp / this.bossActor.maxHp;
      }
    } else if (this.activeMission?.id === 8 && this.stage === 1 && this.targetVehicle && !this.targetVehicle.destroyed) {
      bossName = 'КОМАНДИРСКИЙ ДЖИП «ЭКЛИПСА»';
      bossHpRatio = this.targetVehicle.hp / this.targetVehicle.maxHp;
    }

    return {
      activeMission: this.activeMission,
      objectiveText: this.objectiveText,
      subText: this.subText,
      timerSeconds: this.timer,
      bossName,
      bossHpRatio,
      markers: this.markers,
    };
  }

  // ==================== ACT V: SPECIAL OPERATIONS (M16–M21) ====================
  private setupMission16(host: MissionHost): void {
    this.stage = 0;
    this.objectiveText = '1/3: Доберись до станции «Пустынный остров» (-180, 760)';
    this.subText = 'Следуй по жёлтому маркеру. Там тебя ждёт бронепоезд «Эклипса».';
    this.markers = [{ x: -180, z: 760, radius: 8, color: 0xfacc15, type: 'goto', label: 'Станция Пустынный остров' }];
  }

  private updateMission16(host: MissionHost): void {
    if (this.stage === 0) {
      if (this.distToAnyPlayer(host, -180, 760) < 16) {
        this.stage = 1;
        this.objectiveText = '2/3: Зачисти охрану поезда (5 бойцов)';
        this.subText = 'Уничтожь всех охранников на платформе, чтобы захватить состав!';
        for (let i = 0; i < 5; i++) {
          this.missionActors.push(host.spawnActor('syndicate', -195 + i * 8, 750 + (i % 2) * 8, 'rifle', 110, 'm16'));
        }
        this.markers = [];
      }
    } else if (this.stage === 1) {
      const alive = this.missionActors.filter((a) => a.hp > 0);
      this.objectiveText = `2/3: Зачисти охрану поезда (осталось ${alive.length})`;
      if (alive.length === 0) {
        this.stage = 2;
        this.objectiveText = '3/3: Доберись до станции «Аэропорт SVX» (-620, 0)';
        this.subText = 'Сядь в поезд [E] или прорвись к станции «Аэропорт SVX»!';
        this.markers = [{ x: -620, z: 0, radius: 10, color: 0x22c55e, type: 'goto', label: 'Станция Аэропорт SVX' }];
      }
    } else if (this.stage === 2) {
      if (this.distToAnyPlayer(host, -620, 0) < 18) {
        this.completeActiveMission(host);
      }
    }
  }

  private setupMission17(host: MissionHost): void {
    this.stage = 0;
    this.objectiveText = '1/3: Прорвись к ангару Аэропорта SVX (-580, -20)';
    this.subText = 'Доберись до взлётной полосы по жёлтому маркеру.';
    this.markers = [{ x: -580, z: -20, radius: 8, color: 0xfacc15, type: 'goto', label: 'Ангар SVX' }];
  }

  private updateMission17(host: MissionHost): void {
    if (this.stage === 0) {
      if (this.distToAnyPlayer(host, -580, -20) < 16) {
        this.stage = 1;
        this.objectiveText = '2/3: Ликвидируй спецназ у самолёта (6 бойцов)';
        this.subText = 'Зачисти охрану ангара, чтобы освободить взлётную полосу!';
        for (let i = 0; i < 6; i++) {
          this.missionActors.push(host.spawnActor('syndicate', -600 + (i % 3) * 10, -40 - Math.floor(i / 3) * 12, 'rifle', 120, 'm17'));
        }
        this.markers = [];
      }
    } else if (this.stage === 1) {
      const alive = this.missionActors.filter((a) => a.hp > 0);
      this.objectiveText = `2/3: Ликвидируй спецназ у самолёта (осталось ${alive.length})`;
      if (alive.length === 0) {
        this.stage = 2;
        this.objectiveText = '3/3: Захвати самолёт на полосе (-610, -140)';
        this.subText = 'Беги к зелёному маркеру на взлётной полосе для взлёта!';
        this.markers = [{ x: -610, z: -140, radius: 10, color: 0x22c55e, type: 'goto', label: 'Точка взлёта' }];
      }
    } else if (this.stage === 2) {
      if (this.distToAnyPlayer(host, -610, -140) < 16) {
        this.completeActiveMission(host);
      }
    }
  }

  private setupMission18(host: MissionHost): void {
    this.stage = 0;
    this.objectiveText = '1/3: Подойди к Центральному Банку (-70, -120)';
    this.subText = 'Доберись до входа в банк, чтобы начать взлом хранилища.';
    this.markers = [{ x: -70, z: -120, radius: 6, color: 0xfacc15, type: 'goto', label: 'Центральный Банк' }];
  }

  private updateMission18(host: MissionHost): void {
    if (this.stage === 0) {
      if (this.distToAnyPlayer(host, -70, -120) < 12) {
        this.stage = 1;
        this.objectiveText = '2/3: Уничтожь охрану банка (6 бойцов)';
        this.subText = 'Тревога! Ликвидируй охрану и забери золото!';
        for (let i = 0; i < 6; i++) {
          this.missionActors.push(host.spawnActor('police', -85 + (i % 3) * 14, -125 - Math.floor(i / 3) * 10, 'rifle', 115, 'm18'));
        }
        this.markers = [];
      }
    } else if (this.stage === 1) {
      const alive = this.missionActors.filter((a) => a.hp > 0);
      this.objectiveText = `2/3: Уничтожь охрану банка (осталось ${alive.length})`;
      if (alive.length === 0) {
        this.stage = 2;
        this.objectiveText = '3/3: Скройся с золотом на убежище (-140, 158)';
        this.subText = 'Оторвись от полиции и доберись до зелёного маркера!';
        this.markers = [{ x: -140, z: 158, radius: 8, color: 0x22c55e, type: 'goto', label: 'Убежище' }];
      }
    } else if (this.stage === 2) {
      if (this.distToAnyPlayer(host, -140, 158) < 14) {
        this.completeActiveMission(host);
      }
    }
  }

  private setupMission19(host: MissionHost): void {
    this.stage = 0;
    this.objectiveText = '1/3: Проникни в штаб «Эклипса» (0, -70) и заложи C4';
    this.subText = 'Подойди к основанию небоскрёба по жёлтому маркеру.';
    this.markers = [{ x: 0, z: -70, radius: 7, color: 0xfacc15, type: 'goto', label: 'Закладка C4' }];
  }

  private updateMission19(host: MissionHost): void {
    if (this.stage === 0) {
      if (this.distToAnyPlayer(host, 0, -70) < 12) {
        this.stage = 1;
        this.objectiveText = '2/3: Отбейся от наёмников (5 бойцов)';
        this.subText = 'Заряды C4 установлены! Прорвись через охрану на выход!';
        for (let i = 0; i < 5; i++) {
          this.missionActors.push(host.spawnActor('syndicate', -15 + i * 8, -55, 'rifle', 120, 'm19'));
        }
        this.markers = [];
      }
    } else if (this.stage === 1) {
      const alive = this.missionActors.filter((a) => a.hp > 0);
      this.objectiveText = `2/3: Отбейся от наёмников (осталось ${alive.length})`;
      if (alive.length === 0) {
        this.stage = 2;
        this.objectiveText = '3/3: Отойди на безопасную дистанцию (85, -160) для подрыва!';
        this.subText = 'Беги к зелёному маркеру, чтобы активировать детонатор!';
        this.markers = [{ x: 85, z: -160, radius: 8, color: 0x22c55e, type: 'goto', label: 'Точка подрыва' }];
      }
    } else if (this.stage === 2) {
      if (this.distToAnyPlayer(host, 85, -160) < 14) {
        this.completeActiveMission(host);
      }
    }
  }

  private setupMission20(host: MissionHost): void {
    this.stage = 0;
    this.objectiveText = '1/2: Прибудь к вилле босса на острове Старфиш (520, 380)';
    this.subText = 'Доберись до острова Старфиш по мосту или на катере.';
    this.markers = [{ x: 520, z: 380, radius: 10, color: 0xfacc15, type: 'goto', label: 'Вилла босса' }];
  }

  private updateMission20(host: MissionHost): void {
    if (this.stage === 0) {
      if (this.distToAnyPlayer(host, 520, 380) < 18) {
        this.stage = 1;
        this.objectiveText = '2/2: Устрани дона Корлеоне-Вера и его охрану!';
        this.subText = 'Ликвидируй всех телохранителей и самого босса мафии!';
        for (let i = 0; i < 5; i++) {
          this.missionActors.push(host.spawnActor('syndicate', 505 + i * 8, 365, 'rifle', 130, 'm20'));
        }
        this.bossActor = host.spawnActor('boss', 520, 355, 'rifle', 450, 'm20_boss');
        this.missionActors.push(this.bossActor);
        this.markers = [];
      }
    } else if (this.stage === 1) {
      const alive = this.missionActors.filter((a) => a.hp > 0);
      this.objectiveText = `2/2: Устрани босса мафии и охрану (осталось ${alive.length})`;
      if (alive.length === 0) {
        this.completeActiveMission(host);
      }
    }
  }

  private setupMission21(host: MissionHost): void {
    this.stage = 0;
    this.objectiveText = '1/2: Прибудь на Пустынный остров (-180, 820)';
    this.subText = 'Мирные жители под атакой! Доберись до острова на поезде или катере.';
    this.markers = [{ x: -180, z: 820, radius: 12, color: 0xfacc15, type: 'goto', label: 'Пустынный остров' }];
  }

  private updateMission21(host: MissionHost): void {
    if (this.stage === 0) {
      if (this.distToAnyPlayer(host, -180, 820) < 25) {
        this.stage = 1;
        this.objectiveText = '2/2: Защити дома жителей — уничтожь наёмников (7 бойцов)';
        this.subText = 'Ликвидируй всех наёмников на Пустынном острове!';
        for (let i = 0; i < 7; i++) {
          this.missionActors.push(host.spawnActor('syndicate', -220 + i * 14, 800 + (i % 2) * 25, 'rifle', 120, 'm21'));
        }
        this.markers = [];
      }
    } else if (this.stage === 1) {
      const alive = this.missionActors.filter((a) => a.hp > 0);
      this.objectiveText = `2/2: Уничтожь наёмников на острове (осталось ${alive.length})`;
      if (alive.length === 0) {
        this.completeActiveMission(host);
      }
    }
  }
}
