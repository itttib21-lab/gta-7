import * as THREE from 'three';
import { LANDMARKS } from './constants';
import {
  applyVehicleHeadlightVisuals,
  CharacterAppearance,
  CharacterRig,
  createCharacterMesh,
  createVehicleMesh,
  IdlePose,
  VehicleRig,
} from './models';
import { CharacterId, CutsceneActorCue, CutsceneDef, CutsceneShot } from './types';
import { normalizeAngle } from './vehicles';
import { CityWorld } from './world';

export interface CutsceneHudSnapshot {
  active: boolean;
  chapterLabel: string;
  shotIndex: number;
  totalShots: number;
  titleCard: string;
  titleSub: string;
  speaker?: CharacterId;
  speakerName: string;
  speakerRole: string;
  subtitle: string;
  progress: number;
}

function mapCharToAppearance(id: CharacterId): CharacterAppearance {
  if (id === 'mateo' || id === 'max') return 'mateo';
  if (id === 'viki') return 'viki';
  if (id === 'danny') return 'danny';
  if (id === 'dima') return 'dima';
  if (id === 'elena') return 'elena';
  if (id === 'gromov') return 'gromov';
  if (id === 'krass') return 'boss';
  return 'police';
}

export const CUTSCENES: Record<string, CutsceneDef> = {
  intro_opening: {
    id: 'intro_opening',
    chapterLabel: 'ПРОЛОГ • НОВАЯ САНТА-ВЕРА',
    actors: [
      { id: 'mateo', x: -58.8, z: 86.2, yaw: Math.PI * 0.72, defaultPose: 'lean_cool' },
      { id: 'dima', x: -55.8, z: 83.4, yaw: -Math.PI * 0.25, defaultPose: 'cross_arms' },
    ],
    cars: [
      { type: 'muscle', color: 0xdc2626, startX: -53.2, startZ: 80.5, yaw: 0.35, headlights: true },
      { type: 'supercar', color: 0x05d9e8, startX: -48, startZ: 93, endX: -18, endZ: 93, yaw: Math.PI / 2, headlights: true },
    ],
    shots: [
      {
        duration: 6.2,
        timeOfDay: 7.4,
        weather: 'clear',
        camStart: [315, 28, 225],
        camEnd: [255, 16, 175],
        lookStart: [245, 6, 185],
        lookEnd: [235, 8, 170],
        fov: 54,
        titleCard: 'VERA NOIR: ЭКЛИПС',
        titleSub: '«Три судьбы. Один город. Никаких правил»',
        subtitle: 'Санта-Вера растёт быстрее, чем успевают сохнуть дожди. Новая Бэйсайд-Марина, неон Чайнатауна, виллы Виста-Хайтс...',
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Голос за кадром',
      },
      {
        duration: 5.8,
        camStart: [-155, 24, -145],
        camEnd: [-185, 18, -195],
        lookStart: [-175, 9, -175],
        lookEnd: [-205, 8, -205],
        fov: 52,
        subtitle: 'Где-то под красными арками Чайнатауна прячется гений-хакер, а в старом каньоне затаился списанный детектив...',
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Голос за кадром',
      },
      {
        duration: 5.8,
        camStart: [-145, 28, 128],
        camEnd: [-72, 11, 98],
        lookStart: [-100, 8, 86],
        lookEnd: [-57, 2.2, 85],
        fov: 54,
        titleCard: 'АКТ I • ОГНИ БЭЙСАЙДА',
        titleSub: 'Линия Матео • Гараж Морро-Сол',
        subtitle: 'Но всё начинается с меня. Обычный механик-курьер, реставрированный V8 и звонок от Димы ранним утром.',
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Морро-Сол',
        actorCues: {
          mateo: { walkTo: [-57.6, 85.0], pose: 'idle' },
          dima: { pose: 'wave', lookAt: 'mateo' },
        },
      },
      {
        duration: 5.8,
        camStart: [-53.4, 2.2, 87.8],
        camEnd: [-54.8, 2.0, 86.2],
        lookStart: [-56.6, 1.48, 84.4],
        lookEnd: [-56.4, 1.48, 84.2],
        fov: 44,
        orbitDeg: 18,
        speaker: 'dima',
        speakerName: 'Дима «Гаечный»',
        speakerRole: 'Владелец гаража',
        subtitle: '«Валькирия V8» блестит как новая, Матео! Отгони её в Бэйсайд-Марину и забери деньги на пляже — синдикат «Эклипс» уже требует аренду.',
        actorCues: {
          dima: { pose: 'inspect_map', lookAt: 'mateo' },
          mateo: { pose: 'fist_bump', lookAt: 'dima' },
        },
      },
    ],
  },

  m2_intro: {
    id: 'm2_intro',
    chapterLabel: 'АКТ I • МИССИЯ 2 • ЛИНИЯ МАТЕО',
    actors: [
      { id: 'mateo', x: -58.5, z: 85.2, yaw: 0.4, defaultPose: 'phone_call' },
      { id: 'elena', x: -55.4, z: 86.4, yaw: -2.2, defaultPose: 'lean_cool' },
    ],
    cars: [
      { type: 'moto', color: 0xff2a6d, startX: -54.5, startZ: 88.2, yaw: 1.2, headlights: true },
    ],
    shots: [
      {
        duration: 5.4,
        timeOfDay: 18.8,
        weather: 'clear',
        camStart: [-53.5, 2.1, 89.2],
        camEnd: [-56.5, 1.9, 89.6],
        lookStart: [-56.8, 1.45, 85.8],
        lookEnd: [-57.0, 1.45, 85.8],
        fov: 45,
        titleCard: 'ФОНАРИ ЧАЙНАТАУНА',
        titleSub: 'Заказ от неизвестного хакера',
        speaker: 'elena',
        speakerName: 'Елена Вега',
        speakerRole: 'Связной',
        subtitle: 'Матео, есть шанс обнулить долг Димы за один вечер. Таинственный хакер из Неон-Чайнатауна ищет водителя, который не боится скорости.',
        actorCues: {
          elena: { pose: 'talk_emphatic', lookAt: 'mateo' },
          mateo: { pose: 'cross_arms', lookAt: 'elena' },
        },
      },
      {
        duration: 5.0,
        camStart: [-175, 14, -155],
        camEnd: [-175, 9, -165],
        lookStart: [-175, 6, -175],
        lookEnd: [-175, 5, -175],
        fov: 50,
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Линия Матео',
        subtitle: 'Беру кибербайк «Вайпер-900» и пистолет на всякий случай. Увидимся под красными фонарями!',
      },
    ],
  },

  m3_intro: {
    id: 'm3_intro',
    chapterLabel: 'АКТ I • МИССИЯ 3 • ВСТРЕЧА С ВИКИ',
    actors: [
      { id: 'mateo', x: -175.5, z: -172.0, yaw: 0.2, defaultPose: 'phone_call' },
      { id: 'viki', x: -173.2, z: -170.5, yaw: -2.4, defaultPose: 'hack_tablet' },
    ],
    cars: [
      { type: 'muscle', color: 0xf59e0b, startX: -170, startZ: -176, yaw: 1.5, headlights: true },
    ],
    shots: [
      {
        duration: 5.6,
        timeOfDay: 20.6,
        weather: 'rain',
        camStart: [-171.2, 2.2, -168.0],
        camEnd: [-176.2, 1.9, -168.4],
        lookStart: [-174.2, 1.45, -171.2],
        lookEnd: [-174.2, 1.45, -171.2],
        fov: 45,
        titleCard: 'СЕРВЕР НА ПРИЧАЛЕ',
        titleSub: 'Матео + Вики • Первый союз',
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Хакер Неон-Чайнатауна',
        subtitle: 'Так ты и есть Матео? У нас проблема: боевики «Эклипса» выследили мой сервер и увезли его в Порт Сан-Лазаро!',
        actorCues: {
          viki: { pose: 'hack_tablet', lookAt: 'mateo' },
          mateo: { pose: 'nod_agree', lookAt: 'viki' },
        },
      },
      {
        duration: 5.0,
        camStart: [-177.2, 2.0, -170.0],
        camEnd: [-175.8, 2.0, -169.0],
        lookStart: [-173.4, 1.45, -170.8],
        lookEnd: [-174.5, 1.45, -171.5],
        fov: 44,
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Морро-Сол',
        subtitle: 'Садись, Вики — отобьём твой сервер прямо на причале. Если у тебя есть компромат на «Эклипс», он спасёт весь мой район.',
        actorCues: {
          mateo: { pose: 'point', lookAt: 'viki' },
          viki: { pose: 'nod_agree', lookAt: 'mateo' },
        },
      },
    ],
  },

  m4_intro: {
    id: 'm4_intro',
    chapterLabel: 'АКТ II • ПАРАЛЛЕЛЬНЫЕ ТЕНИ • ДЕБЮТ ВИКИ',
    actors: [
      { id: 'viki', x: -208.5, z: -206.0, yaw: 0.4, defaultPose: 'hack_tablet' },
      { id: 'mateo', x: -206.0, z: -205.2, yaw: -2.2, defaultPose: 'lean_cool' },
    ],
    cars: [
      { type: 'sports', color: 0x05d9e8, startX: -203, startZ: -209, yaw: 1.4, headlights: true },
    ],
    shots: [
      {
        duration: 5.8,
        timeOfDay: 11.5,
        weather: 'clear',
        camStart: [-204.2, 2.3, -201.8],
        camEnd: [-209.5, 2.0, -202.2],
        lookStart: [-207.4, 1.45, -205.6],
        lookEnd: [-207.4, 1.45, -205.6],
        fov: 45,
        titleCard: 'ЦИФРОВОЙ СЛЕД «ЭГИДЫ»',
        titleSub: '🔓 Вики Лоренц теперь в игре! Параллельная ветка',
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Штаб Чайнатауна',
        subtitle: 'Разделимся, Матео. Пока ты прощупываешь гоночную элиту на Виста-Хайтс, я тихо подключусь к трём узлам слежки «Эгиды» в центре.',
        actorCues: {
          viki: { pose: 'hack_tablet', lookAt: 'mateo' },
          mateo: { pose: 'nod_agree', lookAt: 'viki' },
        },
      },
    ],
  },

  m5_intro: {
    id: 'm5_intro',
    chapterLabel: 'АКТ II • МИССИЯ 5 • ПАРАЛЛЕЛЬНО: МАТЕО',
    actors: [
      { id: 'mateo', x: 218.5, z: -356.0, yaw: 0.5, defaultPose: 'lean_cool' },
      { id: 'elena', x: 221.2, z: -355.2, yaw: -2.2, defaultPose: 'talk_emphatic' },
    ],
    cars: [
      { type: 'supercar', color: 0x05d9e8, startX: 220, startZ: -348, yaw: Math.PI / 2, headlights: true },
    ],
    shots: [
      {
        duration: 5.6,
        timeOfDay: 17.5,
        weather: 'clear',
        camStart: [224, 3.2, -349],
        camEnd: [215, 2.4, -352],
        lookStart: [220, 1.4, -355],
        lookEnd: [220, 1.2, -348],
        fov: 48,
        titleCard: 'КОРОЛИ ВИСТА-ХАЙТС',
        titleSub: 'Линия Матео • Гиперкар «Солярис Apex»',
        speaker: 'elena',
        speakerName: 'Елена Вега',
        speakerRole: 'Обзорная Виста-Хайтс',
        subtitle: 'Пока Вики вскрывает серверы в центре, нам нужен пропуск в закрытый клуб Виста-Хайтс. Выиграй этот заезд на «Солярис Apex»!',
        actorCues: {
          elena: { pose: 'point', lookAt: 'mateo' },
          mateo: { pose: 'celebrate', lookAt: 'elena' },
        },
      },
    ],
  },

  m6_intro: {
    id: 'm6_intro',
    chapterLabel: 'АКТ II • МИССИЯ 6 • ОСВОБОЖДЕНИЕ ДЭННИ',
    actors: [
      { id: 'viki', x: -568.5, z: 12.0, yaw: -0.6, defaultPose: 'tactical_crouch', weapon: 'smg' },
      { id: 'danny', x: -571.5, z: 8.5, yaw: 2.3, defaultPose: 'aim_standoff', weapon: 'pistol' },
    ],
    shots: [
      {
        duration: 5.6,
        timeOfDay: 22.0,
        weather: 'fog',
        camStart: [-564, 3.0, 16],
        camEnd: [-573, 2.2, 15],
        lookStart: [-570, 1.4, 10],
        lookEnd: [-570, 1.4, 10],
        fov: 46,
        titleCard: 'АРХИВ СТАЛЬ-СИТИ',
        titleSub: 'Вики находит пропавшего детектива Дэнни Ковача',
        speaker: 'danny',
        speakerName: 'Дэнни «Кэш» Ковач',
        speakerRole: 'Экс-детектив • В осаде',
        subtitle: 'Громов подставил меня и прислал чистильщиков «Эклипса» в Сталь-Сити! Прикрой меня, пока забираем три кейса архива — я в долгу не останусь!',
        actorCues: {
          danny: { pose: 'aim_standoff', lookAt: 'viki' },
          viki: { pose: 'tactical_crouch', lookAt: 'danny' },
        },
      },
    ],
  },

  m7_intro: {
    id: 'm7_intro',
    chapterLabel: 'АКТ III • ТРИ ЛИНИИ ФРОНТА • ДЕБЮТ ДЭННИ',
    actors: [
      { id: 'danny', x: -535.0, z: -310.0, yaw: 0.2, defaultPose: 'cross_arms', weapon: 'rifle' },
      { id: 'viki', x: -532.5, z: -311.5, yaw: -2.3, defaultPose: 'hack_tablet' },
      { id: 'mateo', x: -537.5, z: -311.2, yaw: 1.8, defaultPose: 'lean_cool' },
    ],
    cars: [
      { type: 'monster', color: 0x14532d, startX: -527, startZ: -305, yaw: -1.2, headlights: true },
    ],
    shots: [
      {
        duration: 6.0,
        timeOfDay: 16.4,
        weather: 'clear',
        camStart: [-528, 3.4, -303],
        camEnd: [-539, 2.3, -306],
        lookStart: [-535, 1.5, -311],
        lookEnd: [-535, 1.5, -311],
        fov: 48,
        titleCard: 'ВОЗВРАЩЕНИЕ КОВАЧА',
        titleSub: '🔓 Дэнни Ковач в строю! Каньон-Спидвей и «Голиаф 6x6»',
        speaker: 'danny',
        speakerName: 'Дэнни «Кэш» Ковач',
        speakerRole: 'Бункер Склад-13',
        subtitle: 'Все трое наконец в сборе. У каждого свой счёт к Крассу: Матео держит Морро-Сол, Вики ломает сеть, а я прямо сейчас разнесу блокпост Громова на «Голиафе 6x6»!',
        actorCues: {
          danny: { pose: 'point', lookAt: 'mateo' },
          viki: { pose: 'nod_agree', lookAt: 'danny' },
          mateo: { pose: 'nod_agree', lookAt: 'danny' },
        },
      },
    ],
  },

  m8_intro: {
    id: 'm8_intro',
    chapterLabel: 'АКТ III • МИССИЯ 8 • ЛИНИЯ МАТЕО',
    actors: [
      { id: 'mateo', x: -58.0, z: 85.0, yaw: 0.4, defaultPose: 'tactical_crouch', weapon: 'smg' },
      { id: 'dima', x: -55.8, z: 83.4, yaw: -1.8, defaultPose: 'talk_emphatic' },
    ],
    shots: [
      {
        duration: 5.2,
        timeOfDay: 19.2,
        weather: 'clear',
        camStart: [-52.5, 2.4, 89.2],
        camEnd: [-59.0, 2.2, 88.8],
        lookStart: [-56.8, 1.45, 84.5],
        lookEnd: [-56.8, 1.45, 84.5],
        fov: 46,
        titleCard: 'ДОЛГ БЭЙСАЙДА',
        titleSub: 'Ответный удар «Эклипса» по Гаражу Димы',
        speaker: 'dima',
        speakerName: 'Дима «Гаечный»',
        speakerRole: 'Гараж Морро-Сол',
        subtitle: 'Матео, чёрные внедорожники «Эклипса» перекрыли улицу! Они идут за тобой — бери ствол, держим оборону гаража!',
        actorCues: {
          dima: { pose: 'talk_emphatic', lookAt: 'mateo' },
          mateo: { pose: 'aim_standoff', lookAt: 'dima' },
        },
      },
    ],
  },

  m9_intro: {
    id: 'm9_intro',
    chapterLabel: 'АКТ III • МИССИЯ 9 • ЛИНИЯ ВИКИ',
    actors: [
      { id: 'viki', x: -70.0, z: 32.0, yaw: Math.PI, defaultPose: 'hack_tablet' },
      { id: 'gromov', x: -70.0, z: 16.0, yaw: 0, defaultPose: 'phone_call' },
    ],
    cars: [
      { type: 'van', color: 0x1e3a5f, startX: LANDMARKS.policeImpoundVan.x, startZ: LANDMARKS.policeImpoundVan.z, yaw: 0, headlights: true },
    ],
    shots: [
      {
        duration: 5.5,
        timeOfDay: 23.0,
        weather: 'rain',
        camStart: [-64, 4.5, 36],
        camEnd: [-74, 2.6, 35],
        lookStart: [-70, 1.6, 26],
        lookEnd: [-70, 1.5, 16],
        fov: 47,
        titleCard: 'ПРИЗРАК В СЕТИ',
        titleSub: 'Ночной ливень • Угон броневика инкассации',
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Под дождём',
        subtitle: 'Идеальный ливень: камеры слепнут, асфальт как зеркало. Забираем бронефургон Громова с шифр-кодами «Санта-Вера Федерал»!',
        actorCues: {
          viki: { pose: 'hack_tablet' },
          gromov: { pose: 'phone_call' },
        },
      },
    ],
  },

  m10_intro: {
    id: 'm10_intro',
    chapterLabel: 'АКТ III • МИССИЯ 10 • ЛИНИЯ ДЭННИ',
    actors: [
      { id: 'danny', x: -332.0, z: -12.0, yaw: -1.4, defaultPose: 'cross_arms', weapon: 'rifle' },
    ],
    cars: [
      { type: 'monster', color: 0x1e293b, startX: -338, startZ: -18, yaw: 0.4, headlights: true },
    ],
    shots: [
      {
        duration: 5.2,
        timeOfDay: 15.0,
        weather: 'clear',
        camStart: [-326, 3.2, -7],
        camEnd: [-336, 2.6, -6],
        lookStart: [-332, 1.5, -12],
        lookEnd: [-345, 2.0, -18],
        fov: 48,
        titleCard: 'КАНЬОН БЕЗ ПРАВИЛ',
        titleSub: 'Дэнни отрезает воздушную связь «Эклипса»',
        speaker: 'danny',
        speakerName: 'Дэнни «Кэш» Ковач',
        speakerRole: 'Аэропорт SVX',
        subtitle: 'Пока Вики и Матео готовят удар по Виста-Хайтс, я вырублю четыре ретранслятора Красса вокруг аэропорта. Никакой авиации, никаких подкреплений!',
        actorCues: {
          danny: { pose: 'aim_standoff' },
        },
      },
    ],
  },

  m11_intro: {
    id: 'm11_intro',
    chapterLabel: 'АКТ III • МИССИЯ 11 • ВИКИ + МАТЕО',
    actors: [
      { id: 'viki', x: 262.0, z: -378.0, yaw: Math.PI, defaultPose: 'tactical_crouch', weapon: 'smg' },
      { id: 'mateo', x: 266.0, z: -377.0, yaw: Math.PI, defaultPose: 'aim_standoff', weapon: 'rifle' },
    ],
    cars: [
      { type: 'supercar', color: 0xa855f7, startX: 256, startZ: -372, yaw: 1.5, headlights: true },
    ],
    shots: [
      {
        duration: 5.5,
        timeOfDay: 21.4,
        weather: 'fog',
        camStart: [269, 3.2, -372],
        camEnd: [259, 2.4, -373],
        lookStart: [264, 1.5, -378],
        lookEnd: [265, 2.5, -395],
        fov: 46,
        titleCard: 'ОСОБНЯК НА ВИСТА-ХАЙТС',
        titleSub: 'Пересечение веток • Биометрический мастер-ключ',
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Холмы Виста-Хайтс',
        subtitle: 'За этим бассейном — вилла главного финансиста «Эклипса». Берём биометрический мастер-ключ от ячейки №01 и растворяемся в тумане!',
        actorCues: {
          viki: { pose: 'point', lookAt: 'mateo' },
          mateo: { pose: 'nod_agree', lookAt: 'viki' },
        },
      },
    ],
  },

  m12_intro: {
    id: 'm12_intro',
    chapterLabel: 'АКТ IV • ОПЕРАЦИЯ «ЭКЛИПС» • МИССИЯ 12',
    actors: [
      { id: 'danny', x: -20.0, z: 432.0, yaw: 0, defaultPose: 'aim_standoff', weapon: 'rifle' },
    ],
    shots: [
      {
        duration: 5.2,
        timeOfDay: 18.2,
        weather: 'rain',
        camStart: [-14, 4.2, 426],
        camEnd: [-25, 2.6, 427],
        lookStart: [-20, 1.6, 434],
        lookEnd: [-20, 2.0, 448],
        fov: 48,
        titleCard: 'ТЯЖЁЛЫЙ АРСЕНАЛ ФОРТ-ВЕРЫ',
        titleSub: 'Подготовка к большому налёту',
        speaker: 'danny',
        speakerName: 'Дэнни «Кэш» Ковач',
        speakerRole: 'Гавань Форт-Вера',
        subtitle: 'Перед штурмом «Санта-Вера Федерал» нам нужны гранаты и броня. Вынесем склады «Эклипса» прямо на южном острове!',
      },
    ],
  },

  m13_intro: {
    id: 'm13_intro',
    chapterLabel: 'АКТ IV • МИССИЯ 13 • НОЧНОЙ БЛЭКАУТ',
    actors: [
      { id: 'viki', x: 70.0, z: -44.0, yaw: 0.4, defaultPose: 'hack_tablet' },
    ],
    cars: [
      { type: 'moto', color: 0x05d9e8, startX: 70, startZ: -38, yaw: -Math.PI / 2, headlights: true },
    ],
    shots: [
      {
        duration: 5.4,
        timeOfDay: 23.4,
        weather: 'storm',
        camStart: [76, 4.0, -39],
        camEnd: [66, 2.4, -40],
        lookStart: [70, 1.5, -44],
        lookEnd: [0, 32, -70],
        fov: 50,
        titleCard: 'БЛЭКАУТ САНТА-ВЕРЫ',
        titleSub: 'Вики обрушивает защиту «Эгиды» под грозой',
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Неон-Драйв',
        subtitle: 'Гроза накрыла небоскрёбы — мой выход. Три перегруженных энергоузла, и вся электроника банка погаснет ровно на двадцать секунд!',
      },
    ],
  },

  m14_intro: {
    id: 'm14_intro',
    chapterLabel: 'АКТ IV • МИССИЯ 14 • ВСЕ ТРОЕ В ДЕЛЕ',
    actors: [
      { id: 'mateo', x: -72.0, z: -112.0, yaw: Math.PI, defaultPose: 'aim_standoff', weapon: 'rifle' },
      { id: 'viki', x: -70.0, z: -113.5, yaw: Math.PI, defaultPose: 'hack_tablet' },
      { id: 'danny', x: -67.8, z: -112.0, yaw: Math.PI, defaultPose: 'tactical_crouch', weapon: 'rifle' },
    ],
    cars: [
      { type: 'monster', color: 0x111827, startX: -54, startZ: -105, yaw: Math.PI, headlights: true },
    ],
    shots: [
      {
        duration: 5.8,
        timeOfDay: 22.8,
        weather: 'rain',
        camStart: [-64, 2.8, -106],
        camEnd: [-76, 2.5, -107],
        lookStart: [-70, 1.6, -113],
        lookEnd: [-70, 2.4, -120],
        fov: 46,
        titleCard: 'ОГРАБЛЕНИЕ «САНТА-ВЕРА ФЕДЕРАЛ»',
        titleSub: 'Матео + Вики + Дэнни • Все линии сошлись!',
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Главный Банк',
        subtitle: 'Блэкаут прошёл чисто! Вики — к сейфу, Дэнни — держи левый фланг, я прикрою вход. Забираем чёрную кассу Красса!',
        actorCues: {
          mateo: { pose: 'point', lookAt: 'viki' },
          viki: { pose: 'hack_tablet', lookAt: 'mateo' },
          danny: { pose: 'nod_agree', lookAt: 'mateo' },
        },
      },
    ],
  },

  m15_intro: {
    id: 'm15_intro',
    chapterLabel: 'АКТ IV • ГРАНД-ФИНАЛ • ОПЕРАЦИЯ «ЭКЛИПС»',
    actors: [
      { id: 'danny', x: 6.0, z: -56.0, yaw: 0.4, defaultPose: 'aim_standoff', weapon: 'rifle' },
      { id: 'mateo', x: 3.5, z: -57.2, yaw: 0.2, defaultPose: 'tactical_crouch', weapon: 'rifle' },
      { id: 'viki', x: 8.4, z: -57.0, yaw: -0.4, defaultPose: 'hack_tablet' },
    ],
    cars: [
      { type: 'supercar', color: 0xfacc15, startX: 12, startZ: -52, yaw: 0, headlights: true },
      { type: 'boss', color: 0x0b0b12, startX: 28, startZ: -35, endX: 52, endZ: -35, yaw: Math.PI / 2, headlights: true },
    ],
    shots: [
      {
        duration: 5.6,
        timeOfDay: 23.8,
        weather: 'storm',
        camStart: [12, 3.6, -49],
        camEnd: [1, 2.8, -51],
        lookStart: [6, 1.6, -57],
        lookEnd: [6, 1.6, -57],
        fov: 48,
        titleCard: 'РАССВЕТ НАД САНТА-ВЕРОЙ',
        titleSub: 'Финал • Ураганная охота на Виктора Красса',
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Торре-Веритас',
        subtitle: 'Компромат уже в сети — империя «Эклипса» рухнула! Но Красс уходит на броневике «Цербер V12» через шторм к вертолёту в порту!',
        actorCues: {
          viki: { pose: 'talk_emphatic', lookAt: 'danny' },
          danny: { pose: 'nod_agree', lookAt: 'viki' },
          mateo: { pose: 'nod_agree', lookAt: 'viki' },
        },
      },
      {
        duration: 5.4,
        camStart: [118, 16, 268],
        camEnd: [106, 7.5, 282],
        lookStart: [LANDMARKS.docksHelipad.x, 2.2, LANDMARKS.docksHelipad.z],
        lookEnd: [LANDMARKS.docksHelipad.x, 2.2, LANDMARKS.docksHelipad.z],
        fov: 48,
        speaker: 'krass',
        speakerName: 'Виктор Красс',
        speakerRole: 'Глава Синдиката «Эклипс»',
        subtitle: 'Вы забрали мои деньги, но город всё равно мой! Попробуйте остановить «Цербер V12» посреди этого урагана!',
      },
      {
        duration: 4.8,
        camStart: [8.5, 2.2, -52.5],
        camEnd: [5.5, 2.1, -53.2],
        lookStart: [6.0, 1.5, -56.5],
        lookEnd: [6.0, 1.5, -56.5],
        fov: 44,
        speaker: 'danny',
        speakerName: 'Дэнни «Кэш» Ковач',
        speakerRole: 'Троица Санта-Веры',
        subtitle: 'Матео, Вики — пора закрыть дело «Эклипса» раз и навсегда. По машинам!',
        actorCues: {
          danny: { pose: 'point', lookAt: 'mateo' },
          mateo: { pose: 'celebrate', lookAt: 'danny' },
          viki: { pose: 'nod_agree', lookAt: 'danny' },
        },
      },
    ],
  },

  epilogue_sunrise: {
    id: 'epilogue_sunrise',
    chapterLabel: 'ЭПИЛОГ • НОВАЯ САНТА-ВЕРА',
    actors: [
      { id: 'mateo', x: 220, z: -360, yaw: 0, defaultPose: 'celebrate' },
      { id: 'viki', x: 217.5, z: -360.5, yaw: 0.3, defaultPose: 'lean_cool' },
      { id: 'danny', x: 222.5, z: -360.5, yaw: -0.3, defaultPose: 'cross_arms' },
    ],
    cars: [
      { type: 'supercar', color: 0x05d9e8, startX: 213, startZ: -353, yaw: 0.4, headlights: false },
      { type: 'muscle', color: 0xdc2626, startX: 227, startZ: -353, yaw: -0.4, headlights: false },
    ],
    shots: [
      {
        duration: 6.2,
        timeOfDay: 6.5,
        weather: 'clear',
        camStart: [228, 3.2, -352],
        camEnd: [212, 3.6, -352],
        lookStart: [220, 1.6, -360],
        lookEnd: [220, 1.8, -360],
        fov: 48,
        titleCard: 'САНТА-ВЕРА СВОБОДНА',
        titleSub: 'Матео, Вики и Дэнни • Эпилог на Виста-Хайтс',
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Эпилог',
        subtitle: 'Синдикат «Эклипс» пал, «Эгида» отключена, а три разные дороги привели нас на вершину Виста-Хайтс.',
        actorCues: {
          viki: { pose: 'talk_emphatic', lookAt: 'mateo' },
          mateo: { pose: 'celebrate', lookAt: 'viki' },
          danny: { pose: 'nod_agree', lookAt: 'viki' },
        },
      },
      {
        duration: 6.2,
        timeOfDay: 7.4,
        camStart: [220, 14, -338],
        camEnd: [185, 42, -260],
        lookStart: [120, 12, -200],
        lookEnd: [0, 26, -60],
        fov: 54,
        orbitDeg: 24,
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Эпилог',
        subtitle: 'От Бэйсайд-Марины и Чайнатауна до Каньон-Спидвей — теперь весь этот город наш. Погнали кататься!',
        actorCues: {
          mateo: { pose: 'toast_drink' },
          viki: { pose: 'laugh_warm' },
          danny: { pose: 'celebrate' },
        },
      },
    ],
  },

  // ========================================================
  // POST-STORY SQUAD CUTSCENES WITH MULTIPLE FRIENDS (S7-S10)
  // ========================================================
  side_s7_intro: {
    id: 'side_s7_intro',
    chapterLabel: 'ПОСТ-СЮЖЕТ • КОМАНДНЫЙ НАЛЁТ S7',
    actors: [
      { id: 'mateo', x: 181.5, z: 109.5, yaw: 0.6, defaultPose: 'hands_on_hips', weapon: 'smg' },
      { id: 'viki', x: 184.0, z: 108.4, yaw: -0.9, defaultPose: 'inspect_map', weapon: 'pistol' },
      { id: 'danny', x: 185.6, z: 111.0, yaw: -2.1, defaultPose: 'cross_arms', weapon: 'rifle' },
      { id: 'dima', x: 182.8, z: 112.4, yaw: 2.6, defaultPose: 'lean_cool', weapon: 'smg' },
    ],
    cars: [
      { type: 'supercar', color: 0xa855f7, startX: 177.2, startZ: 114.2, yaw: 0.9, headlights: true },
      { type: 'suv', color: 0x0f172a, startX: 196, startZ: 122, endX: 172, endZ: 122, yaw: -Math.PI / 2, headlights: true },
    ],
    shots: [
      {
        duration: 5.2,
        timeOfDay: 21.4,
        weather: 'clear',
        camStart: [188.5, 2.5, 114.8],
        camEnd: [186.8, 1.9, 112.5],
        lookStart: [183.6, 1.45, 110.2],
        lookEnd: [183.8, 1.45, 109.6],
        fov: 46,
        orbitDeg: 22,
        titleCard: 'БОЛЬШОЙ КУШ: ЧЕТВЁРКА',
        titleSub: 'Матео • Вики • Дэнни • Дима',
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Хакер отряда',
        subtitle: 'Смотрите на голограмму! У Казино-Палас остатки картеля прячут три золотых кейса. Я вскрою их замки, пока вы прикрываете периметр!',
        actorCues: {
          viki: { pose: 'inspect_map', lookAt: 'mateo' },
          mateo: { pose: 'nod_agree', lookAt: 'viki' },
          danny: { pose: 'hands_on_hips', lookAt: 'viki' },
          dima: { pose: 'lean_cool', lookAt: 'viki' },
        },
      },
      {
        duration: 4.6,
        camStart: [180.0, 1.95, 113.6],
        camEnd: [181.2, 1.85, 112.4],
        lookStart: [184.5, 1.45, 110.5],
        lookEnd: [184.2, 1.45, 110.2],
        fov: 42,
        dutchRoll: -0.04,
        speaker: 'danny',
        speakerName: 'Дэнни «Кэш» Ковач',
        speakerRole: 'Штурмовик',
        subtitle: 'Семь наёмников? Да для нашей четвёрки это просто вечерняя разминка! Держись рядом, Матео — заходим синхронно!',
        actorCues: {
          danny: { pose: 'draw_weapon', lookAt: 'mateo' },
          dima: { pose: 'laugh_warm', lookAt: 'danny' },
          mateo: { pose: 'fist_bump', lookAt: 'danny' },
          viki: { pose: 'hack_tablet', lookAt: 'mateo' },
        },
      },
    ],
  },

  side_s8_intro: {
    id: 'side_s8_intro',
    chapterLabel: 'ПОСТ-СЮЖЕТ • ОБОРОНА ОСТРОВА ЗВЁЗД S8',
    actors: [
      { id: 'mateo', x: 538.5, z: 429.2, yaw: 0.7, defaultPose: 'toast_drink', weapon: 'rifle' },
      { id: 'elena', x: 541.2, z: 428.6, yaw: -1.1, defaultPose: 'laugh_warm', weapon: 'smg' },
      { id: 'viki', x: 542.0, z: 431.4, yaw: -2.3, defaultPose: 'toast_drink', weapon: 'smg' },
      { id: 'danny', x: 538.8, z: 432.2, yaw: 2.3, defaultPose: 'dance', weapon: 'rifle' },
    ],
    cars: [
      { type: 'suv', color: 0x111827, startX: 520, startZ: 416, endX: 544, endZ: 418, yaw: Math.PI / 2, headlights: true },
      { type: 'sports', color: 0xec4899, startX: 546, startZ: 435, yaw: -1.1, headlights: true },
    ],
    shots: [
      {
        duration: 4.6,
        timeOfDay: 19.6,
        weather: 'clear',
        camStart: [545.2, 2.3, 434.2],
        camEnd: [543.5, 1.9, 433.0],
        lookStart: [540.2, 1.45, 430.2],
        lookEnd: [540.4, 1.45, 430.0],
        fov: 46,
        orbitDeg: 26,
        titleCard: 'ОБОРОНА ОСТРОВА ЗВЁЗД',
        titleSub: 'Матео • Елена • Вики • Дэнни',
        speaker: 'elena',
        speakerName: 'Елена Вега',
        speakerRole: 'Союзник отряда',
        subtitle: 'За нашу победу над «Эклипсом»! Тихий вечер на Старфиш-Айленд, музыка и лучшие друзья — что может пойти не так?',
        actorCues: {
          elena: { pose: 'toast_drink', lookAt: 'mateo' },
          mateo: { pose: 'laugh_warm', lookAt: 'elena' },
          viki: { pose: 'toast_drink', lookAt: 'elena' },
          danny: { pose: 'dance', lookAt: 'elena' },
        },
      },
      {
        duration: 4.8,
        camStart: [536.2, 1.8, 433.8],
        camEnd: [537.5, 2.0, 431.6],
        lookStart: [541.0, 1.4, 427.5],
        lookEnd: [541.5, 1.3, 422.0],
        fov: 44,
        dutchRoll: 0.055,
        speaker: 'danny',
        speakerName: 'Дэнни «Кэш» Ковач',
        speakerRole: 'Детектив-ветеран',
        subtitle: 'Сглазила, Елена! Чёрные джипы «Эклипса» прорвали мост! К оружию, команда — держим виллу и отбиваем три волны!',
        actorCues: {
          danny: { pose: 'draw_weapon', lookAt: 'elena', walkTo: [539.8, 430.8] },
          mateo: { pose: 'draw_weapon', lookAt: 'danny' },
          viki: { pose: 'brace_cover', lookAt: 'danny' },
          elena: { pose: 'aim_standoff', lookAt: 'danny' },
        },
      },
    ],
  },

  side_s9_intro: {
    id: 'side_s9_intro',
    chapterLabel: 'ПОСТ-СЮЖЕТ • ПЕРЕХВАТ КОНВОЯ S9',
    actors: [
      { id: 'mateo', x: -349.5, z: 118.4, yaw: 0.4, defaultPose: 'hands_on_hips', weapon: 'rifle' },
      { id: 'dima', x: -346.6, z: 118.2, yaw: -1.4, defaultPose: 'inspect_map', weapon: 'smg' },
      { id: 'danny', x: -347.8, z: 121.0, yaw: -2.6, defaultPose: 'salute', weapon: 'rifle' },
    ],
    cars: [
      { type: 'muscle', color: 0xf59e0b, startX: -344.2, startZ: 122.4, yaw: 0.5, headlights: true },
      { type: 'swat', color: 0x1e293b, startX: -395, startZ: 108, endX: -320, endZ: 108, yaw: Math.PI / 2, headlights: true },
    ],
    shots: [
      {
        duration: 5.0,
        timeOfDay: 16.5,
        weather: 'clear',
        camStart: [-343.2, 2.4, 115.6],
        camEnd: [-345.0, 1.9, 116.2],
        lookStart: [-348.0, 1.45, 119.2],
        lookEnd: [-348.2, 1.45, 119.2],
        fov: 46,
        orbitDeg: -20,
        titleCard: 'ЗОЛОТОЙ КОНВОЙ SVX',
        titleSub: 'Матео • Дима • Дэнни',
        speaker: 'dima',
        speakerName: 'Дима «Гаечный»',
        speakerRole: 'Механик отряда',
        subtitle: 'Вон они идут по трассе у аэропорта! Два броневика контрабандистов, набитых золотыми слитками. Маслкар заправлен, я и Дэнни прикроем с флангов!',
        actorCues: {
          dima: { pose: 'point', lookAt: 'mateo' },
          mateo: { pose: 'fist_bump', lookAt: 'dima' },
          danny: { pose: 'salute', lookAt: 'mateo' },
        },
      },
    ],
  },

  side_s10_intro: {
    id: 'side_s10_intro',
    chapterLabel: 'ПОСТ-СЮЖЕТ • ГРАНД-ФИНАЛ S10',
    actors: [
      { id: 'mateo', x: 242.0, z: 46.0, yaw: 0.0, defaultPose: 'hands_on_hips', weapon: 'rifle' },
      { id: 'viki', x: 244.4, z: 47.2, yaw: -0.7, defaultPose: 'inspect_map', weapon: 'smg' },
      { id: 'danny', x: 239.6, z: 47.4, yaw: 0.7, defaultPose: 'cross_arms', weapon: 'rifle' },
      { id: 'dima', x: 243.4, z: 49.4, yaw: -2.2, defaultPose: 'lean_cool', weapon: 'smg' },
      { id: 'elena', x: 240.6, z: 49.6, yaw: 2.2, defaultPose: 'wave', weapon: 'pistol' },
    ],
    cars: [
      { type: 'supercar', color: 0xfacc15, startX: 235.5, startZ: 44.5, yaw: 0.45, headlights: true },
      { type: 'sports', color: 0x05d9e8, startX: 248.8, startZ: 44.5, yaw: -0.45, headlights: true },
      { type: 'muscle', color: 0xff2a6d, startX: 242.0, startZ: 39.2, yaw: Math.PI / 2, headlights: true },
    ],
    shots: [
      {
        duration: 5.4,
        timeOfDay: 18.2,
        weather: 'clear',
        camStart: [248.5, 3.1, 54.2],
        camEnd: [236.2, 2.2, 53.8],
        lookStart: [242.0, 1.45, 47.6],
        lookEnd: [242.0, 1.45, 47.6],
        fov: 48,
        orbitDeg: 32,
        titleCard: 'НОЧЬ ЛЕГЕНД: ВСЯ БАНДА',
        titleSub: 'Матео • Вики • Дэнни • Дима • Елена',
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Лидер команды',
        subtitle: 'Вся пятёрка снова вместе! Последний отряд наёмников засел на вершине у Обсерватории Серра-Альта. Прокатимся кортежем через весь город и закроем этот вопрос навсегда!',
        actorCues: {
          mateo: { pose: 'talk_emphatic', lookAt: 'viki' },
          viki: { pose: 'inspect_map', lookAt: 'mateo' },
          danny: { pose: 'salute', lookAt: 'mateo' },
          dima: { pose: 'fist_bump', lookAt: 'mateo' },
          elena: { pose: 'nod_agree', lookAt: 'mateo' },
        },
      },
      {
        duration: 4.5,
        camStart: [242.2, 1.85, 52.8],
        camEnd: [242.0, 2.4, 55.6],
        lookStart: [242.0, 1.45, 47.0],
        lookEnd: [242.0, 1.5, 46.5],
        fov: 44,
        speaker: 'viki',
        speakerName: 'Виктория «Вики» Лоренц',
        speakerRole: 'Команда Санта-Веры',
        subtitle: 'Маршрут проложен: Пирс Сол-Бич → Центральная площадь → штурм Обсерватории! По машинам, легенды!',
        actorCues: {
          viki: { pose: 'celebrate', lookAt: 'mateo' },
          mateo: { pose: 'celebrate', lookAt: 'viki' },
          danny: { pose: 'draw_weapon', lookAt: 'mateo' },
          dima: { pose: 'laugh_warm', lookAt: 'viki' },
          elena: { pose: 'fist_bump', lookAt: 'mateo' },
        },
      },
    ],
  },

  side_s10_outro: {
    id: 'side_s10_outro',
    chapterLabel: 'ФИНАЛ • ЛЕГЕНДЫ САНТА-ВЕРЫ',
    actors: [
      { id: 'mateo', x: 254.0, z: 36.0, yaw: 0.1, defaultPose: 'toast_drink' },
      { id: 'viki', x: 256.2, z: 36.8, yaw: -0.6, defaultPose: 'laugh_warm' },
      { id: 'danny', x: 251.8, z: 36.9, yaw: 0.6, defaultPose: 'toast_drink' },
      { id: 'dima', x: 255.2, z: 38.8, yaw: -2.1, defaultPose: 'dance' },
      { id: 'elena', x: 252.8, z: 38.8, yaw: 2.1, defaultPose: 'celebrate' },
    ],
    cars: [
      { type: 'supercar', color: 0xfacc15, startX: 248.5, startZ: 34.0, yaw: 0.5, headlights: true },
      { type: 'sports', color: 0x05d9e8, startX: 259.8, startZ: 34.2, yaw: -0.5, headlights: true },
    ],
    shots: [
      {
        duration: 5.8,
        timeOfDay: 18.8,
        weather: 'clear',
        camStart: [259.5, 2.3, 43.2],
        camEnd: [248.5, 2.6, 43.5],
        lookStart: [254.0, 1.45, 37.2],
        lookEnd: [254.0, 1.45, 37.2],
        fov: 46,
        orbitDeg: 38,
        titleCard: 'ЛЕГЕНДЫ САНТА-ВЕРЫ',
        titleSub: 'Вся команда в сборе • Сол-Бич',
        speaker: 'elena',
        speakerName: 'Елена Вега',
        speakerRole: 'Празднование на пляже',
        subtitle: 'Мы сделали это вместе! Ни один синдикат, ни один картель больше не посмеет тронуть наш город!',
        actorCues: {
          elena: { pose: 'toast_drink', lookAt: 'mateo' },
          mateo: { pose: 'toast_drink', lookAt: 'elena' },
          viki: { pose: 'laugh_warm', lookAt: 'elena' },
          danny: { pose: 'celebrate', lookAt: 'elena' },
          dima: { pose: 'dance', lookAt: 'mateo' },
        },
      },
      {
        duration: 5.5,
        camStart: [254.0, 2.2, 44.5],
        camEnd: [262.0, 9.5, 58.0],
        lookStart: [254.0, 1.6, 36.8],
        lookEnd: [254.0, 3.2, 34.0],
        fov: 52,
        orbitDeg: -22,
        speaker: 'mateo',
        speakerName: 'Матео «Тигр» Дуарте',
        speakerRole: 'Лидер команды',
        subtitle: 'А главное — мы всегда можем собраться снова одним нажатием [G]. За друзей и за бесконечное лето в Санта-Вере!',
        actorCues: {
          mateo: { pose: 'celebrate' },
          viki: { pose: 'toast_drink' },
          danny: { pose: 'fist_bump' },
          dima: { pose: 'celebrate' },
          elena: { pose: 'wave' },
        },
      },
    ],
  },
};

interface StagedCutsceneActor {
  id: CharacterId;
  rig: CharacterRig;
  x: number;
  z: number;
  yaw: number;
  defaultPose: IdlePose;
}

interface StagedCutsceneCar {
  rig: VehicleRig;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  yaw: number;
  wheelSpin: number;
}

export class CutsceneManager {
  public active = false;
  private current: CutsceneDef | null = null;
  private shotIdx = 0;
  private shotElapsed = 0;
  private stagedActors: StagedCutsceneActor[] = [];
  private stagedCars: StagedCutsceneCar[] = [];
  private cinemaKeyLight: THREE.PointLight | null = null;
  private cinemaRimLight: THREE.PointLight | null = null;
  private onCompleteCb: (() => void) | null = null;

  constructor(private scene: THREE.Scene) {}

  public play(id: string, world: CityWorld, onComplete: () => void): boolean {
    const def = CUTSCENES[id];
    if (!def || def.shots.length === 0) {
      onComplete();
      return false;
    }

    this.cleanupActors();
    this.current = def;
    this.shotIdx = 0;
    this.shotElapsed = 0;
    this.active = true;
    this.onCompleteCb = onComplete;

    // 3-Point Cinematic Key & Rim Lighting for expressive actor close-ups even at night!
    this.cinemaKeyLight = new THREE.PointLight(0xffedd5, 2.2, 22, 1.4);
    this.cinemaRimLight = new THREE.PointLight(0x38bdf8, 1.4, 20, 1.5);
    this.scene.add(this.cinemaKeyLight, this.cinemaRimLight);

    // Stage 3D actors with full skeletal rigs & weapons
    if (def.actors) {
      for (let i = 0; i < def.actors.length; i++) {
        const a = def.actors[i];
        const rig = createCharacterMesh(mapCharToAppearance(a.id), i + 5);
        rig.root.position.set(a.x, world.getGroundHeight(a.x, a.z), a.z);
        rig.root.rotation.y = a.yaw;
        rig.setWeapon(a.weapon ?? 'fists');
        this.scene.add(rig.root);
        this.stagedActors.push({
          id: a.id,
          rig,
          x: a.x,
          z: a.z,
          yaw: a.yaw,
          defaultPose: (a.defaultPose as IdlePose) ?? 'idle',
        });
      }
    }

    // Stage 3D showcase/moving background cars for grounded cinematic life!
    if (def.cars) {
      for (const c of def.cars) {
        const rig = createVehicleMesh(c.type, c.color);
        rig.root.position.set(c.startX, world.getGroundHeight(c.startX, c.startZ), c.startZ);
        rig.root.rotation.y = c.yaw;
        applyVehicleHeadlightVisuals(rig, c.headlights ? 0.92 : 0, {
          highBeam: false,
          fogBoost: 0.22,
          grounded: true,
        });
        this.scene.add(rig.root);
        this.stagedCars.push({
          rig,
          startX: c.startX,
          startZ: c.startZ,
          endX: c.endX ?? c.startX,
          endZ: c.endZ ?? c.startZ,
          yaw: c.yaw,
          wheelSpin: 0,
        });
      }
    }

    this.applyShotAtmosphere(def.shots[0], world);
    return true;
  }

  private applyShotAtmosphere(shot: CutsceneShot, world: CityWorld): void {
    if (shot.timeOfDay !== undefined) {
      world.setTimeOfDay(shot.timeOfDay);
    }
    if (shot.weather !== undefined) {
      world.setWeather(shot.weather);
    }
    if (shot.actorCues) {
      for (const st of this.stagedActors) {
        const cue = shot.actorCues[st.id];
        if (cue?.weapon) {
          st.rig.setWeapon(cue.weapon);
        }
      }
    }
  }

  public advanceShot(world: CityWorld): void {
    if (!this.active || !this.current) return;
    this.shotIdx++;
    this.shotElapsed = 0;
    if (this.shotIdx >= this.current.shots.length) {
      this.finish();
    } else {
      this.applyShotAtmosphere(this.current.shots[this.shotIdx], world);
    }
  }

  public skip(): void {
    if (!this.active) return;
    this.finish();
  }

  private finish(): void {
    this.active = false;
    this.current = null;
    this.cleanupActors();
    const cb = this.onCompleteCb;
    this.onCompleteCb = null;
    cb?.();
  }

  private cleanupActors(): void {
    for (const a of this.stagedActors) {
      this.scene.remove(a.rig.root);
    }
    this.stagedActors = [];
    for (const c of this.stagedCars) {
      this.scene.remove(c.rig.root);
    }
    this.stagedCars = [];
    if (this.cinemaKeyLight) {
      this.scene.remove(this.cinemaKeyLight);
      this.cinemaKeyLight = null;
    }
    if (this.cinemaRimLight) {
      this.scene.remove(this.cinemaRimLight);
      this.cinemaRimLight = null;
    }
  }

  public update(dt: number, elapsed: number, camera: THREE.PerspectiveCamera, world: CityWorld): CutsceneHudSnapshot {
    if (!this.active || !this.current) {
      return {
        active: false,
        chapterLabel: '',
        shotIndex: 0,
        totalShots: 0,
        titleCard: '',
        titleSub: '',
        speakerName: '',
        speakerRole: '',
        subtitle: '',
        progress: 0,
      };
    }

    const shot = this.current.shots[this.shotIdx];
    this.shotElapsed += dt;

    if (this.shotElapsed >= shot.duration) {
      this.advanceShot(world);
      if (!this.active || !this.current) {
        return {
          active: false,
          chapterLabel: '',
          shotIndex: 0,
          totalShots: 0,
          titleCard: '',
          titleSub: '',
          speakerName: '',
          speakerRole: '',
          subtitle: '',
          progress: 1,
        };
      }
    }

    const activeShot = this.current.shots[this.shotIdx];
    const t = THREE.MathUtils.clamp(this.shotElapsed / Math.max(0.1, activeShot.duration), 0, 1);
    // Quintic cinema ease-in-out for buttery smooth dolly moves
    const smoothT = t * t * t * (t * (t * 6 - 15) + 10);

    // Subtle organic cinema handheld breathing
    const breathX = Math.sin(elapsed * 0.85) * 0.032;
    const breathY = Math.cos(elapsed * 1.15) * 0.025;

    let cx = THREE.MathUtils.lerp(activeShot.camStart[0], activeShot.camEnd[0], smoothT) + breathX;
    const cy = THREE.MathUtils.lerp(activeShot.camStart[1], activeShot.camEnd[1], smoothT) + breathY;
    let cz = THREE.MathUtils.lerp(activeShot.camStart[2], activeShot.camEnd[2], smoothT);

    const lx = THREE.MathUtils.lerp(activeShot.lookStart[0], activeShot.lookEnd[0], smoothT);
    const ly = THREE.MathUtils.lerp(activeShot.lookStart[1], activeShot.lookEnd[1], smoothT);
    const lz = THREE.MathUtils.lerp(activeShot.lookStart[2], activeShot.lookEnd[2], smoothT);

    // Optional silky orbital camera arc around focal point!
    if (activeShot.orbitDeg && Math.abs(activeShot.orbitDeg) > 0.1) {
      const angle = THREE.MathUtils.degToRad(activeShot.orbitDeg) * (smoothT - 0.5);
      const dx = cx - lx;
      const dz = cz - lz;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      cx = lx + dx * cosA - dz * sinA;
      cz = lz + dx * sinA + dz * cosA;
    }

    camera.position.set(cx, cy, cz);
    camera.lookAt(lx, ly, lz);
    if (activeShot.dutchRoll) {
      camera.rotateZ(activeShot.dutchRoll * Math.sin(smoothT * Math.PI));
    }
    const targetFov = activeShot.fov ?? 52;
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 4.5));
      camera.updateProjectionMatrix();
    }

    // Track cinematic key/rim lights dynamically around active speaker or focal group!
    if (this.cinemaKeyLight && this.cinemaRimLight) {
      const focusId = activeShot.focusActor ?? activeShot.speaker;
      const focusActor = focusId ? this.stagedActors.find((st) => st.id === focusId) : this.stagedActors[0];
      const fx = focusActor ? focusActor.x : lx;
      const fz = focusActor ? focusActor.z : lz;
      this.cinemaKeyLight.position.set(fx + (cx - fx) * 0.45, 3.1, fz + (cz - fz) * 0.45);
      this.cinemaRimLight.position.set(fx - (cx - fx) * 0.35, 2.5, fz - (cz - fz) * 0.35);
    }

    // Animate staged 3D cars smoothly across scene with subtle V8 engine/suspension life
    const totalProgress = (this.shotIdx + t) / Math.max(1, this.current.shots.length);
    for (const c of this.stagedCars) {
      const dist = Math.hypot(c.endX - c.startX, c.endZ - c.startZ);
      if (dist > 0.2) {
        const nx = THREE.MathUtils.lerp(c.startX, c.endX, totalProgress);
        const nz = THREE.MathUtils.lerp(c.startZ, c.endZ, totalProgress);
        const gy = world.getGroundHeight(nx, nz);
        const bounce = Math.abs(Math.sin(elapsed * 9.5)) * 0.015;
        c.rig.root.position.set(nx, gy + bounce, nz);
        c.wheelSpin += dt * 11;
        for (const w of c.rig.wheels) {
          w.rotation.x = c.wheelSpin;
        }
      } else {
        // Gentle parked V8 idle rumble
        c.rig.bodyGroup.position.y = Math.sin(elapsed * 18) * 0.005;
      }
    }

    // Rich skeletal acting & walking choreography for EVERY staged 3D actor!
    for (let ai = 0; ai < this.stagedActors.length; ai++) {
      const a = this.stagedActors[ai];
      const cue: CutsceneActorCue | undefined = activeShot.actorCues?.[a.id];
      let walkSpeed = 0;

      // 1. Walk smoothly toward choreographed mark if assigned
      if (cue?.walkTo) {
        const dx = cue.walkTo[0] - a.x;
        const dz = cue.walkTo[1] - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.12) {
          const stepSpd = 2.6;
          const step = Math.min(dist, stepSpd * dt);
          a.x += (dx / dist) * step;
          a.z += (dz / dist) * step;
          const walkYaw = Math.atan2(dx, dz);
          a.yaw += normalizeAngle(walkYaw - a.yaw) * Math.min(1, dt * 8);
          walkSpeed = stepSpd;
        }
      }

      // 2. Natural eye-contact turning toward target actor or current speaker!
      if (walkSpeed < 0.1) {
        let targetYaw = cue?.yaw ?? a.yaw;
        const lookTargetId = cue?.lookAt ?? (activeShot.speaker && activeShot.speaker !== a.id ? activeShot.speaker : undefined);
        if (lookTargetId) {
          const other = this.stagedActors.find((o) => o.id === lookTargetId);
          if (other) {
            targetYaw = Math.atan2(other.x - a.x, other.z - a.z);
          }
        }
        a.yaw += normalizeAngle(targetYaw - a.yaw) * Math.min(1, dt * 4.8);
      }

      // 3. Choose expressive acting pose: explicit cue > active speaker > varied natural listener!
      let pose: IdlePose = a.defaultPose;
      if (cue?.pose) {
        pose = cue.pose as IdlePose;
      } else if (activeShot.speaker === a.id) {
        pose = 'talk_emphatic';
      } else if (activeShot.speaker) {
        const listenerPoses: IdlePose[] = ['nod_agree', 'hands_on_hips', 'cross_arms', 'lean_cool'];
        pose = a.defaultPose === 'idle' ? listenerPoses[ai % listenerPoses.length] : a.defaultPose;
      }

      const aiming = pose === 'aim_standoff' || pose === 'draw_weapon' || pose === 'tactical_crouch';
      a.rig.root.position.set(a.x, world.getGroundHeight(a.x, a.z), a.z);
      a.rig.root.rotation.y = a.yaw;
      a.rig.animate(dt, walkSpeed, aiming, 0, pose, t);
    }

    world.update(dt, elapsed, lx, lz);

    return {
      active: true,
      chapterLabel: this.current.chapterLabel ?? '',
      shotIndex: this.shotIdx + 1,
      totalShots: this.current.shots.length,
      titleCard: activeShot.titleCard ?? '',
      titleSub: activeShot.titleSub ?? '',
      speaker: activeShot.speaker,
      speakerName: activeShot.speakerName ?? '',
      speakerRole: activeShot.speakerRole ?? '',
      subtitle: activeShot.subtitle ?? '',
      progress: t,
    };
  }
}
