import { LANDMARKS, MISSIONS } from './constants';
import { Actor, ExplosiveProp, PickupKind, WorldPickup } from './entities';
import { DialogueLine, MissionDef, MissionMarkerInfo, ProtagonistId, WeaponId, WeatherType } from './types';
import { Vehicle, VehicleRole } from './vehicles';

export interface MissionHost {
  playerX: number;
  playerZ: number;
  playerVehicle: Vehicle | null;
  wantedLevel: number;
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

  // ==========================================
  // M1: ТИХОЕ УТРО В МОРРО-СОЛ (Calm slow-burn tour!)
  // ==========================================
  private setupMission1(host: MissionHost): void {
    this.objectiveText = 'Доедь до пляжного кафе «Тропикана» на Сол-Бич';
    this.subText = 'Спокойная утренняя поездка: сядь в авто [F] и следуй к жёлтому маяку у океана';

    host.spawnVehicle('sedan', -46, 95, Math.PI / 2, 'mission_ally', 0x3b82f6);

    host.queueDialogue([
      {
        speaker: 'dima',
        speakerName: 'Дима «Гаечный»',
        role: 'Гараж Морро-Сол',
        text: 'Не гони, Матео — прокатись через центр к Сол-Бич. Возле кафе «Тропикана» старый механик оставил нам блок зажигания.',
        duration: 5.2,
        isPhone: true,
      },
      {
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        role: 'Морро-Сол',
        text: 'Принял. Заодно посмотрю, как сильно изменился пляж за эти годы.',
        duration: 4.2,
      },
    ]);
  }

  // ==========================================
  // M2: РАБОТА НА СОЛ-БИЧ (Dealership -> Casino -> First ambush)
  // ==========================================
  private setupMission2(host: MissionHost): void {
    this.objectiveText = 'Забери спорткар «Аврора GT» у автосалона «Люкс-Моторс»';
    this.subText = 'Следуй к голубому маяку на Набережной Эдема';

    this.targetVehicle = host.spawnVehicle(
      'sports',
      LANDMARKS.dealershipSpawn.x,
      LANDMARKS.dealershipSpawn.z,
      0,
      'mission_target',
      0x05d9e8
    );

    host.queueDialogue([
      {
        speaker: 'danny',
        speakerName: 'Дэнни «Кэш» Ковач',
        role: 'Брокер Сол-Бич',
        text: 'Голубая «Аврора GT» уже оформлена у «Люкс-Моторс». Подай её ко входу в Казино «Сол-Бич Палас» — и без царапин!',
        duration: 5.2,
        isPhone: true,
      },
    ]);
  }

  // ==========================================
  // M3: ЧЁРНАЯ БУХГАЛТЕРИЯ (Viki's quiet grounded street recon!)
  // ==========================================
  private setupMission3(host: MissionHost): void {
    this.checkpoints = [
      { x: LANDMARKS.bank.x, z: LANDMARKS.bank.z, label: 'Точка 1: Банк' },
      { x: LANDMARKS.centralPlaza.x, z: LANDMARKS.centralPlaza.z, label: 'Точка 2: Центральный парк' },
      { x: LANDMARKS.beachPier.x, z: LANDMARKS.beachPier.z, label: 'Точка 3: Пирс Сол-Бич' },
    ];
    this.checkpointIdx = 0;
    this.holdProgress = 0;
    this.holdTarget = 5.0;

    this.objectiveText = 'Осмотри точку инкассации у Банка (1 / 3)';
    this.subText = 'Спокойно подъедь к голубому маяку и задержись на 5 секунд, чтобы записать номера';

    host.spawnVehicle('sedan', 70, -35, -Math.PI / 2, 'mission_ally', 0x6366f1);

    host.queueDialogue([
      {
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        role: 'Аналитик',
        text: 'Без оружия и без спешки — просто проедем мимо трёх точек инкассации. Первая остановка прямо у Федерального Банка.',
        duration: 5.5,
      },
    ]);
  }

  // ==========================================
  // M4: ДОЛГ ПЕРЕД КВАРТАЛОМ (Act II opens)
  // ==========================================
  private setupMission4(host: MissionHost): void {
    this.objectiveText = 'Отбей 3 кассы квартала у рэкетиров картеля (0 / 3)';
    this.subText = 'Пистолет «Сокол-9» готов (слот 2, стрельба ЛКМ). Охрана у лавок вооружена';
    host.unlockWeapon('pistol', 120);

    const stashes = [
      { x: -105, z: -35 },
      { x: 105, z: -105 },
      { x: 175, z: -105 },
    ];

    for (const s of stashes) {
      this.missionPickups.push(host.spawnPickup('mission_stash', s.x, s.z, 550, 'm4'));
      this.missionActors.push(
        host.spawnActor('syndicate', s.x - 4.5, s.z + 3, 'pistol', 60, 'm4'),
        host.spawnActor('syndicate', s.x + 4.5, s.z - 3, 'pistol', 65, 'm4')
      );
    }

    host.spawnPickup('health', 35, -70, 50, 'm4');
    host.spawnPickup('armor', 140, -105, 50, 'm4');

    host.queueDialogue([
      {
        speaker: 'danny',
        speakerName: 'Дэнни «Кэш» Ковач',
        role: 'Брокер',
        text: 'Я отметил на карте три точки, где ребята «Красного Прилива» собрали дань с лавок. Спокойно забери сумки и возвращайся домой.',
        duration: 5.5,
        isPhone: true,
      },
    ]);
  }

  // ==========================================
  // M5: НОЧНОЙ ЗАЕЗД НЕОН-ДРАЙВ (6-checkpoint mega-city race!)
  // ==========================================
  private setupMission5(host: MissionHost): void {
    this.checkpoints = [
      { x: 245, z: -105, label: 'Сол-Бич Север' },
      { x: 245, z: 105, label: 'Курортная аллея' },
      { x: 105, z: 245, label: 'Подъезд к Порту' },
      { x: -105, z: 175, label: 'Морро-Сол' },
      { x: -175, z: -35, label: 'Брайтон-Крик' },
      { x: 105, z: -35, label: 'Финиш: Неон-Драйв' },
    ];
    this.checkpointIdx = 0;
    this.timer = 195;

    this.objectiveText = 'Пройди ночной круг по Санта-Вере (0 / 6)';
    this.subText = 'Комфортный запас времени — Shift для ускорения, Пробел для дрифта';

    host.spawnVehicle('sports', 70, -35, Math.PI / 2, 'mission_ally', 0xff2a6d);
    this.chaseVehicles.push(
      host.spawnVehicle('suv', 175, -35, -Math.PI / 2, 'syndicate_chase', 0x0b0b12)
    );

    host.queueDialogue([
      {
        speaker: 'elena',
        speakerName: 'Елена Вега',
        role: 'Клуб «Мираж»',
        text: '«Аврора GT» уже заправлена у входа. Пройди спокойным кругом 6 маяков через набережную и центр — получишь пропуска в порт.',
        duration: 5.5,
        isPhone: true,
      },
    ]);
  }

  // ==========================================
  // M6: АРХИВ ШТРАФСТОЯНКИ (Grounded impound heist)
  // ==========================================
  private setupMission6(host: MissionHost): void {
    this.objectiveText = 'Проберись на штрафстоянку и угони фургон «Гром»';
    this.subText = 'Штрафстоянка в центре — обезвредь 3 охранников и садись в фургон';

    this.targetVehicle = host.spawnVehicle(
      'van',
      LANDMARKS.policeImpoundVan.x,
      LANDMARKS.policeImpoundVan.z,
      0,
      'mission_target',
      0x1e3a5f
    );

    this.missionActors.push(
      host.spawnActor('police', -82, 16, 'pistol', 60, 'm6'),
      host.spawnActor('police', -58, 16, 'pistol', 60, 'm6'),
      host.spawnActor('police', -70, 4, 'pistol', 65, 'm6')
    );

    host.spawnPickup('armor', -70, 29, 60, 'm6');
    host.spawnPickup('health', -56, 30, 50, 'm6');
  }

  // ==========================================
  // M7: СЕЙФ «САНТА-ВЕРА ФЕДЕРАЛ» (Grounded bank job!)
  // ==========================================
  private setupMission7(host: MissionHost): void {
    this.holdProgress = 0;
    this.holdTarget = 18.0;
    this.waveSpawned = false;

    this.objectiveText = 'Подойди ко входу в Банк — начнём вскрытие ячейки';
    this.subText = 'Внедорожник отхода уже припаркован прямо рядом с колоннами';

    host.unlockWeapon('rifle', 120);
    host.grantArmor(100);
    host.spawnVehicle('suv', -54, -105, Math.PI, 'mission_ally', 0x111827);
    host.spawnPickup('health', -84, -118, 60, 'm7');
    host.spawnPickup('armor', -56, -118, 75, 'm7');
  }

  // ==========================================
  // M8: ЦЕНА ПРЕДАТЕЛЬСТВА (Garage defense + Courier chase)
  // ==========================================
  private setupMission8(host: MissionHost): void {
    this.objectiveText = 'Отрази налёт картеля на Гараж Димы (осталось 4)';
    this.subText = 'Держи укрытие и защити мастерскую в Морро-Сол';

    host.grantArmor(100);
    const ambushes = [
      { x: -38, z: 86, w: 'pistol' as WeaponId },
      { x: -72, z: 105, w: 'smg' as WeaponId },
      { x: -42, z: 66, w: 'pistol' as WeaponId },
      { x: -64, z: 105, w: 'smg' as WeaponId },
    ];
    for (const a of ambushes) {
      this.missionActors.push(host.spawnActor('syndicate', a.x, a.z, a.w, 68, 'm8'));
    }
    host.spawnPickup('health', -66, 76, 75, 'm8');
    host.spawnPickup('armor', -52, 76, 75, 'm8');
  }

  // ==========================================
  // M9: СКЛАДЫ ПОРТА САН-ЛАЗАРО (Port Sabotage)
  // ==========================================
  private setupMission9(host: MissionHost): void {
    this.objectiveText = 'Уничтожь 4 склада контрабанды в Порту Сан-Лазаро (0 / 4)';
    this.subText = 'Стреляй по красным бочкам или бросай гранаты [5]';

    host.unlockWeapon('grenade', 8);
    host.unlockWeapon('rifle', 150);

    const depots = [
      { x: -60, z: 290 },
      { x: -5, z: 286 },
      { x: 55, z: 298 },
      { x: 122, z: 292 },
    ];

    for (const d of depots) {
      this.missionProps.push(host.spawnExplosive(d.x, d.z, 'cargo_depot', 'm9'));
      this.missionActors.push(
        host.spawnActor('syndicate', d.x - 6, d.z - 5, 'pistol', 65, 'm9'),
        host.spawnActor('syndicate', d.x + 6, d.z + 4, 'smg', 70, 'm9')
      );
    }

    host.spawnPickup('health', -25, 270, 75, 'm9');
    host.spawnPickup('armor', 35, 270, 75, 'm9');
    host.spawnPickup('ammo', 88, 270, 1, 'm9');
  }

  // ==========================================
  // M10 (FINALE): УРАГАН «КАССАНДРА»: РАССВЕТ
  // ==========================================
  private setupMission10(host: MissionHost): void {
    host.setWeather('storm');
    this.objectiveText = 'Посреди урагана перехвати броневик Виктора Красса «Цербер V12»!';
    this.subText = 'Он мчится через город к вертолёту в Порту Сан-Лазаро — останови его!';

    host.spawnVehicle('sports', -54, 72, 0, 'mission_ally', 0xfbbf24);
    host.grantArmor(100);

    this.targetVehicle = host.spawnVehicle('boss', 35, -35, 0, 'boss', 0x0b0b12);
    this.targetVehicle.locked = true;
    this.targetVehicle.waypoints = [
      { x: 35, z: 35 },
      { x: 105, z: 35 },
      { x: 175, z: 35 },
      { x: 175, z: 175 },
      { x: 105, z: 175 },
      { x: 105, z: 245 },
      { x: 95, z: 282 },
    ];

    this.chaseVehicles.push(host.spawnVehicle('suv', 35, -48, 0, 'syndicate_chase', 0x18181b));
    host.spawnPickup('health', 72, 280, 75, 'm10');
    host.spawnPickup('armor', 118, 280, 75, 'm10');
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
        this.updateMission3(dt, host);
        break;
      case 4:
        this.updateMission4(host);
        break;
      case 5:
        this.updateMission5(host);
        break;
      case 6:
        this.updateMission6(host);
        break;
      case 7:
        this.updateMission7(dt, host);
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
    }
  }

  private updateMission1(host: MissionHost): void {
    if (this.stage === 0) {
      this.markers = [{ x: LANDMARKS.beachCafe.x, z: LANDMARKS.beachCafe.z, radius: 4.8, color: 0xfacc15, type: 'goto', label: 'Кафе Тропикана' }];
      if (this.distToAnyPlayer(host, LANDMARKS.beachCafe.x, LANDMARKS.beachCafe.z) < 9.0) {
        this.stage = 1;
        host.playCheckpointSound();
        this.objectiveText = 'Загляни в супермаркет «Вера-Март 24/7» за провизией';
        this.subText = 'Посылка в багажнике! Следуй к зелёному маяку по пути в гараж';
        host.queueDialogue([
          {
            speaker: 'mateo',
            speakerName: 'Матео «Тигр» Дуарте',
            role: 'Пляж Сол-Бич',
            text: 'Запчасти забрал. Видел на набережной патрули «Центуриона» — теперь здесь сканируют даже номера у пляжа.',
            duration: 4.8,
          },
          {
            speaker: 'dima',
            speakerName: 'Дима «Гаечный»',
            role: 'Гараж Морро-Сол',
            text: 'А я тебе говорил! Заскочи по пути в «Вера-Март» за кофе и батареями — и возвращайся в гараж.',
            duration: 4.6,
            isPhone: true,
          },
        ]);
      }
    } else if (this.stage === 1) {
      this.markers = [{ x: LANDMARKS.supermarketEast.x, z: LANDMARKS.supermarketEast.z, radius: 4.8, color: 0x22c55e, type: 'goto', label: 'Вера-Март' }];
      if (this.distToAnyPlayer(host, LANDMARKS.supermarketEast.x, LANDMARKS.supermarketEast.z) < 9.0) {
        this.stage = 2;
        host.playCheckpointSound();
        this.objectiveText = 'Возвращайся с посылкой в Гараж Димы';
        this.subText = 'Жёлтый маяк в районе Склонов Морро-Сол';
        host.queueDialogue([
          {
            speaker: 'mateo',
            speakerName: 'Матео «Тигр» Дуарте',
            role: 'Восточный Центр',
            text: 'Всё купил. Еду домой в Морро-Сол — кстати, можно в любой момент заходить в магазины и в свою квартиру на [E].',
            duration: 4.8,
          },
        ]);
      }
    } else {
      this.markers = [{ x: LANDMARKS.garageSpawn.x, z: LANDMARKS.garageSpawn.z, radius: 5.5, color: 0xfacc15, type: 'goto', label: 'Гараж Димы' }];
      if (this.distToAnyPlayer(host, LANDMARKS.garageSpawn.x, LANDMARKS.garageSpawn.z) < 8.5) {
        this.completeActiveMission(host);
      }
    }
  }

  private updateMission2(host: MissionHost): void {
    const car = this.targetVehicle;
    if (!car || car.destroyed) {
      this.abortMission(host);
      host.onMissionFailed('Заказной спорткар «Аврора GT» был уничтожен!');
      return;
    }

    if (this.stage === 0) {
      this.markers = [{ x: car.x, z: car.z, radius: 3.5, color: 0x05d9e8, type: 'vehicle', label: 'Аврора GT' }];
      if (host.playerVehicle === car) {
        this.stage = 1;
        this.objectiveText = 'Доставь «Аврору GT» ко входу в Казино «Сол-Бич Палас»';
        this.subText = 'Аккуратно доедь по Курортной аллее к золотому маяку у пляжа';
        host.playCheckpointSound();
      }
    } else if (this.stage === 1) {
      if (host.playerVehicle !== car) {
        this.objectiveText = 'Вернись за руль «Авроры GT»!';
        this.markers = [{ x: car.x, z: car.z, radius: 3.5, color: 0x05d9e8, type: 'vehicle' }];
        return;
      }
      this.markers = [{ x: LANDMARKS.casinoPalace.x, z: LANDMARKS.casinoPalace.z, radius: 5.5, color: 0xfbbf24, type: 'goto', label: 'Казино Палас' }];
      if (Math.hypot(car.x - LANDMARKS.casinoPalace.x, car.z - LANDMARKS.casinoPalace.z) < 9.5) {
        this.stage = 2;
        host.playCheckpointSound();
        host.unlockWeapon('pistol', 90);
        // Ambush! Two cartel collectors + pursuit SUV!
        this.missionActors.push(
          host.spawnActor('syndicate', 202, 24, 'pistol', 55, 'm2'),
          host.spawnActor('syndicate', 218, 24, 'pistol', 55, 'm2')
        );
        this.chaseVehicles.push(host.spawnVehicle('suv', 245, 35, -Math.PI / 2, 'syndicate_chase', 0x18181b));
        this.objectiveText = 'Засада картеля! Уходи на «Авроре GT» обратно в Гараж Димы!';
        this.subText = 'Жми Shift для Нитро — не дай коллекторам разбить машину!';
        host.queueDialogue([
          {
            speaker: 'danny',
            speakerName: 'Дэнни «Кэш» Ковач',
            role: 'Срочный звонок',
            text: 'Чёрт, Матео, клиент не заплатил картелю — это коллекторы «Красного Прилива»! Срывайся с места и гони тачку в Гараж Димы!',
            duration: 5.4,
            isPhone: true,
          },
        ]);
      }
    } else if (this.stage === 2) {
      if (host.playerVehicle !== car) {
        this.objectiveText = 'Вернись за руль «Авроры GT»!';
        this.markers = [{ x: car.x, z: car.z, radius: 3.5, color: 0x05d9e8, type: 'vehicle' }];
        return;
      }
      this.markers = [{ x: LANDMARKS.garageSpawn.x, z: LANDMARKS.garageSpawn.z, radius: 5.5, color: 0xfacc15, type: 'goto', label: 'Гараж Димы' }];
      if (Math.hypot(car.x - LANDMARKS.garageSpawn.x, car.z - LANDMARKS.garageSpawn.z) < 9.0) {
        this.completeActiveMission(host);
      }
    }
  }

  private updateMission3(dt: number, host: MissionHost): void {
    if (this.stage === 0) {
      const cp = this.checkpoints[this.checkpointIdx];
      this.markers = [{ x: cp.x, z: cp.z, radius: 5.2, color: 0x05d9e8, type: 'checkpoint', label: cp.label }];
      const d = this.distToAnyPlayer(host, cp.x, cp.z);

      if (d < 10.5) {
        this.holdProgress += dt;
        const pct = Math.min(100, Math.round((this.holdProgress / this.holdTarget) * 100));
        this.objectiveText = `Осмотр точки (${cp.label}): ${pct}%`;
        this.subText = 'Спокойно постой рядом с маяком, пока Вики сверяет номера...';

        if (this.holdProgress >= this.holdTarget) {
          this.holdProgress = 0;
          this.checkpointIdx++;
          host.playCheckpointSound();
          if (this.checkpointIdx >= this.checkpoints.length) {
            this.stage = 1;
            this.objectiveText = 'Все 3 точки осмотрены! Вернись в Клуб «Мираж»';
            this.subText = 'Следуй к розовому маяку на Неон-Драйв';
            host.queueDialogue([
              {
                speaker: 'viki',
                speakerName: 'Виктория «Вики» Лоренц',
                role: 'Аналитик',
                text: 'Все номера и графики записаны! Вижу прямую связку между кассами в центре и людьми Красса... Возвращаюсь в «Мираж».',
                duration: 5.2,
              },
            ]);
          } else {
            const next = this.checkpoints[this.checkpointIdx];
            this.objectiveText = `Осмотри точку (${next.label}) (${this.checkpointIdx + 1} / 3)`;
            this.subText = 'Спокойно подъедь к следующему голубому маяку и задержись на 5 секунд';
          }
        }
      } else {
        this.holdProgress = Math.max(0, this.holdProgress - dt * 0.5);
        this.objectiveText = `Осмотри точку (${cp.label}) (${this.checkpointIdx + 1} / 3)`;
        this.subText = 'Подъедь к голубому маяку и задержись на 5 секунд для тихой разведки';
      }
    } else {
      this.markers = [{ x: LANDMARKS.clubMirage.x, z: LANDMARKS.clubMirage.z, radius: 5.2, color: 0xf43f8e, type: 'goto', label: 'Клуб Мираж' }];
      if (this.distToAnyPlayer(host, LANDMARKS.clubMirage.x, LANDMARKS.clubMirage.z) < 8.5) {
        this.completeActiveMission(host);
      }
    }
  }

  private updateMission4(host: MissionHost): void {
    const remaining = this.missionPickups.filter((p) => !p.collected);
    if (this.stage === 0) {
      const got = 3 - remaining.length;
      this.objectiveText = `Отбей кассы квартала у рэкетиров (${got} / 3)`;
      this.markers = remaining.map((p) => ({
        x: p.x,
        z: p.z,
        radius: 2.4,
        color: 0xfacc15,
        type: 'pickup',
      }));
      if (remaining.length === 0) {
        this.stage = 1;
        host.setWantedLevel(2);
        this.objectiveText = 'Верни деньги в Квартиру-Убежище в Морро-Сол!';
        this.subText = 'Копы уже едут — уходи к зелёному маяку твоего дома';
        host.playCheckpointSound();
        host.queueDialogue([
          {
            speaker: 'danny',
            speakerName: 'Дэнни «Кэш» Ковач',
            role: 'Решала',
            text: 'Красиво сработано, Матео! Все три сумки у тебя — вези их в своё убежище в Морро-Сол, там раздадим людям.',
            duration: 4.8,
            isPhone: true,
          },
        ]);
      }
    } else {
      this.markers = [{ x: LANDMARKS.safehouse.x, z: LANDMARKS.safehouse.z, radius: 5.2, color: 0x4ade80, type: 'goto', label: 'Убежище' }];
      if (this.distToAnyPlayer(host, LANDMARKS.safehouse.x, LANDMARKS.safehouse.z) < 8.5) {
        host.setWantedLevel(0);
        host.unlockWeapon('smg', 160);
        this.completeActiveMission(host);
      }
    }
  }

  private updateMission5(host: MissionHost): void {
    const cp = this.checkpoints[this.checkpointIdx];
    this.objectiveText = `Ночной заезд по Санта-Вере (${this.checkpointIdx} / ${this.checkpoints.length}) — ${cp.label ?? ''}`;
    this.markers = [{ x: cp.x, z: cp.z, radius: 6.5, color: 0xfacc15, type: 'checkpoint', label: cp.label }];

    if (this.distToAnyPlayer(host, cp.x, cp.z) < 11.0) {
      host.playCheckpointSound();
      this.checkpointIdx++;
      if (this.timer !== null) this.timer += 12;
      if (this.checkpointIdx >= this.checkpoints.length) {
        this.completeActiveMission(host);
      }
    }
  }

  private updateMission6(host: MissionHost): void {
    const van = this.targetVehicle;
    if (!van || van.destroyed) {
      this.abortMission(host);
      host.onMissionFailed('Бронефургон «Гром» с архивом был уничтожен!');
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
            role: 'Депо Валлор-Айленд',
            text: 'Внимание патрулям! Кто-то угнал архивный фургон со штрафстоянки — перекройте ближайший квартал!',
            duration: 4.8,
            isPhone: true,
          },
          {
            speaker: 'dima',
            speakerName: 'Дима «Гаечный»',
            role: 'Гараж Морро-Сол',
            text: 'Спокойно езжай в мою «Перекраску» рядом с гаражом — перебьём номера и погоня ★★ сразу стихнет!',
            duration: 5.0,
            isPhone: true,
          },
        ]);
      }
    } else if (this.stage === 1) {
      if (host.playerVehicle !== van) {
        this.objectiveText = 'Вернись в фургон «Гром»!';
        this.markers = [{ x: van.x, z: van.z, radius: 4.0, color: 0x38bdf8, type: 'vehicle' }];
        return;
      }
      if (host.wantedLevel > 0) {
        this.objectiveText = 'Сбрось погоню ★★ в «Перекраске» у Гаража Димы!';
        this.subText = 'Заедь под голубой навес «Перекраска» или в «Турбо-Бич»';
        this.markers = [{ x: LANDMARKS.payNSpray.x, z: LANDMARKS.payNSpray.z, radius: 4.8, color: 0x22d3ee, type: 'goto', label: 'Перекраска' }];
      } else {
        this.objectiveText = 'Хвост сброшен! Загони бронефургон в Гараж Димы';
        this.subText = 'Паркуй фургон на жёлтом маркере';
        this.markers = [{ x: LANDMARKS.garageSpawn.x, z: LANDMARKS.garageSpawn.z, radius: 5.5, color: 0xfacc15, type: 'goto', label: 'Гараж Димы' }];
        if (Math.hypot(van.x - LANDMARKS.garageSpawn.x, van.z - LANDMARKS.garageSpawn.z) < 9.0) {
          host.unlockWeapon('rifle', 150);
          host.grantArmor(100);
          this.completeActiveMission(host);
        }
      }
    }
  }

  private updateMission7(dt: number, host: MissionHost): void {
    const bx = LANDMARKS.bank.x;
    const bz = LANDMARKS.bank.z;

    if (this.stage === 0) {
      this.markers = [{ x: bx, z: bz, radius: 5.2, color: 0xa3e635, type: 'goto', label: 'Вход в Банк' }];
      if (this.distToAnyPlayer(host, bx, bz) < 8.0) {
        this.stage = 1;
        host.setWantedLevel(2);
        host.playCheckpointSound();
        this.missionActors.push(
          host.spawnActor('police', bx - 14, bz + 14, 'pistol', 60, 'm7'),
          host.spawnActor('police', bx + 14, bz + 14, 'pistol', 60, 'm7'),
          host.spawnActor('syndicate', bx, bz + 18, 'smg', 70, 'm7')
        );
        host.queueDialogue([
          {
            speaker: 'viki',
            speakerName: 'Виктория «Вики» Лоренц',
            role: 'Взлом сейфа',
            text: 'Я у щитка сигнализации! Прикройте вход 18 секунд, пока открывается ячейка №01!',
            duration: 5.0,
            isPhone: true,
          },
        ]);
      }
    } else if (this.stage === 1) {
      this.markers = [{ x: bx, z: bz, radius: 9.0, color: 0xfacc15, type: 'goto', label: 'Оборона Банка' }];
      const d = this.distToAnyPlayer(host, bx, bz);
      if (d < 22) {
        this.holdProgress += dt;
      }
      const left = Math.max(0, Math.ceil(this.holdTarget - this.holdProgress));
      this.objectiveText = `Прикрывай Вики у Банка! До открытия ячейки: ${left} сек`;
      this.subText = 'Оставайся на площади у входа — держи охрану на дистанции';

      if (!this.waveSpawned && this.holdProgress > 9) {
        this.waveSpawned = true;
        this.missionActors.push(
          host.spawnActor('police', bx - 16, bz + 16, 'pistol', 60, 'm7'),
          host.spawnActor('syndicate', bx + 16, bz + 16, 'smg', 70, 'm7')
        );
      }

      if (this.holdProgress >= this.holdTarget) {
        this.stage = 2;
        host.setWantedLevel(3);
        this.missionPickups.push(host.spawnPickup('mission_stash', bx, bz - 2, 2000, 'm7_key'));
        host.playCheckpointSound();
        this.objectiveText = 'Забери папку с компроматом у входа в Банк!';
        this.subText = 'Хватай золотой кейс и садись во внедорожник отхода';
        host.queueDialogue([
          {
            speaker: 'danny',
            speakerName: 'Дэнни «Кэш» Ковач',
            role: 'Ограбление',
            text: 'Ячейка открыта! Забирай кейс — едем домой в Морро-Сол, по пути легко сбросим патрули ★★★!',
            duration: 5.2,
            isPhone: true,
          },
        ]);
      }
    } else if (this.stage === 2) {
      const keyPickup = this.missionPickups[0];
      if (keyPickup && !keyPickup.collected) {
        this.markers = [{ x: keyPickup.x, z: keyPickup.z, radius: 2.5, color: 0xfacc15, type: 'pickup', label: 'Кейс ячейки №01' }];
      } else {
        this.stage = 3;
        host.playCheckpointSound();
        this.objectiveText = 'Доставь кейс в Квартиру-Убежище (Морро-Сол)!';
        this.subText = 'Можно сбросить погоню в «Перекраске» или доехать напрямую до дома';
      }
    } else {
      this.markers = [{ x: LANDMARKS.safehouse.x, z: LANDMARKS.safehouse.z, radius: 5.5, color: 0x4ade80, type: 'goto', label: 'Убежище' }];
      if (this.distToAnyPlayer(host, LANDMARKS.safehouse.x, LANDMARKS.safehouse.z) < 9.5) {
        host.setWantedLevel(0);
        this.completeActiveMission(host);
      }
    }
  }

  private updateMission8(host: MissionHost): void {
    if (this.stage === 0) {
      const alive = this.missionActors.filter((a) => a.alive);
      this.objectiveText = `Отрази налёт картеля на Гараж Димы (осталось ${alive.length})`;
      this.markers = alive.map((a) => ({
        x: a.x,
        z: a.z,
        radius: 2.2,
        color: 0xef4444,
        type: 'target',
      }));
      if (alive.length === 0) {
        this.stage = 1;
        host.playCheckpointSound();
        this.targetVehicle = host.spawnVehicle('suv', 35, 105, Math.PI / 2, 'boss', 0x18181b);
        this.targetVehicle.locked = true;
        this.targetVehicle.hp = 250;
        this.targetVehicle.maxHp = 250;
        this.targetVehicle.waypoints = [
          { x: 175, z: 105 },
          { x: 175, z: 245 },
          { x: 35, z: 245 },
          { x: 35, z: 105 },
        ];
        this.objectiveText = 'Перехвати и уничтожь командирский джип картеля!';
        this.subText = 'У командира координаты терминала Красса в порту — тарань или расстреляй его!';
        host.queueDialogue([
          {
            speaker: 'dima',
            speakerName: 'Дима «Гаечный»',
            role: 'Гараж Морро-Сол',
            text: 'Гараж отстояли! Но их командирский джип сваливает на восток — догони и останови его, пока он не ушёл в порт!',
            duration: 5.0,
            isPhone: true,
          },
        ]);
      }
    } else {
      const suv = this.targetVehicle;
      if (!suv) return;
      this.markers = [{ x: suv.x, z: suv.z, radius: 4.0, color: 0xef4444, type: 'target', label: 'Командир картеля' }];
      if (suv.destroyed) {
        this.completeActiveMission(host);
      }
    }
  }

  private updateMission9(host: MissionHost): void {
    const aliveDepots = this.missionProps.filter((p) => !p.destroyed);
    const destroyedCount = this.missionProps.length - aliveDepots.length;
    this.objectiveText = `Уничтожь склады контрабанды в Порту Сан-Лазаро (${destroyedCount} / ${this.missionProps.length})`;
    this.subText = 'Стреляй по красным бочкам или бросай гранаты [5]!';

    this.markers = aliveDepots.map((p) => ({
      x: p.x,
      z: p.z,
      radius: 3.4,
      color: 0xef4444,
      type: 'target',
      label: 'Склад',
    }));

    if (aliveDepots.length === 0) {
      host.unlockWeapon('grenade', 10);
      host.grantArmor(100);
      host.queueDialogue([
        {
          speaker: 'krass',
          speakerName: 'Виктор Красс',
          role: 'Глава Синдиката',
          text: 'Дуарте! Лоренц! Вы сожгли мой терминал перед самым штормом?! Встретимся на вертолётной площадке — я лично закопаю вас в этом порту!',
          duration: 5.5,
          isPhone: true,
        },
      ]);
      this.completeActiveMission(host);
    }
  }

  private updateMission10(host: MissionHost): void {
    const bossCar = this.targetVehicle;

    if (this.stage === 0) {
      if (!bossCar) return;
      this.markers = [{ x: bossCar.x, z: bossCar.z, radius: 4.5, color: 0xef4444, type: 'target', label: 'Виктор Красс' }];

      const atHelipad = Math.hypot(bossCar.x - LANDMARKS.docksHelipad.x, bossCar.z - LANDMARKS.docksHelipad.z) < 25;
      const playerNearBoss = this.distToAnyPlayer(host, bossCar.x, bossCar.z) < 28;
      if (atHelipad && !bossCar.destroyed) {
        this.objectiveText = 'Красс у вертолёта! Добей броневик «Цербер V12»!';
      }
      if (bossCar.destroyed || (atHelipad && playerNearBoss && bossCar.hp < bossCar.maxHp * 0.85)) {
        this.stage = 1;
        const spawnX = bossCar.destroyed ? bossCar.x + 3.5 : LANDMARKS.docksHelipad.x - 8;
        const spawnZ = bossCar.destroyed ? bossCar.z + 3.5 : LANDMARKS.docksHelipad.z - 8;

        this.bossActor = host.spawnActor('boss', spawnX, spawnZ, 'rifle', 560, 'm10_boss');
        this.missionActors.push(
          this.bossActor,
          host.spawnActor('syndicate', spawnX - 6, spawnZ + 4, 'smg', 100, 'm10'),
          host.spawnActor('syndicate', spawnX + 6, spawnZ - 4, 'rifle', 105, 'm10'),
          host.spawnActor('syndicate', spawnX + 2, spawnZ + 7, 'smg', 100, 'm10')
        );

        this.objectiveText = 'ЛИКВИДИРУЙ ВИКТОРА КРАССА!';
        this.subText = 'Финальная схватка сквозь ураган «Кассандра» — АК-77 и гранаты!';
        host.playCheckpointSound();
        host.queueDialogue([
          {
            speaker: 'krass',
            speakerName: 'Виктор Красс',
            role: 'Босс Синдиката',
            text: 'Мой броневик?! Тогда разберёмся под этим штормом, щенки — Санта-Вера принадлежит мне!',
            duration: 5.0,
          },
        ]);
      }
    } else {
      if (!this.bossActor) return;
      this.markers = [{ x: this.bossActor.x, z: this.bossActor.z, radius: 2.8, color: 0xef4444, type: 'target', label: 'Виктор Красс' }];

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

    if (this.activeMission?.id === 10) {
      if (this.stage === 0 && this.targetVehicle && !this.targetVehicle.destroyed) {
        bossName = 'БРОНЕВИК КРАССА «ЦЕРБЕР V12»';
        bossHpRatio = this.targetVehicle.hp / this.targetVehicle.maxHp;
      } else if (this.stage === 1 && this.bossActor && this.bossActor.alive) {
        bossName = 'ВИКТОР КРАСС — ГЛАВА СИНДИКАТА';
        bossHpRatio = this.bossActor.hp / this.bossActor.maxHp;
      }
    } else if (this.activeMission?.id === 8 && this.stage === 1 && this.targetVehicle && !this.targetVehicle.destroyed) {
      bossName = 'КОМАНДИРСКИЙ ДЖИП КАРТЕЛЯ';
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
}
