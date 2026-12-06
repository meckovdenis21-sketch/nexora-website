window.COMPANY = {
  "name": "NEXORA Clean",
  "city": "Ваш город",
  "colors": {
    "paper": "#f8f6ef",
    "ink": "#172b23",
    "green": "#184638",
    "lime": "#dce9b9"
  },
  "contacts": {
    "phone": "",
    "address": "",
    "source": ""
  },
  "copy": {
    "title": "Чистый дом.\nСвободный день.",
    "intro": "Уборка квартир и домов. Выберите услугу, узнайте предварительную стоимость и укажите удобную дату.",
    "visualLabel": "Уборка жилых и коммерческих помещений",
    "facts": [
      "Поддерживающая, генеральная и послеремонтная уборка",
      "Дополнительные работы по отдельному расчёту"
    ]
  },
  "services": [
    {
      "id": "regular",
      "name": "Поддерживающая",
      "description": "Регулярная уборка, чтобы дома было приятно каждый день.",
      "rate": 55,
      "minimum": 2500,
      "icon": "spark"
    },
    {
      "id": "deep",
      "name": "Генеральная",
      "description": "Глубокая уборка кухни, санузлов и жилых комнат.",
      "rate": 95,
      "minimum": 4500,
      "icon": "grid"
    },
    {
      "id": "repair",
      "name": "После ремонта",
      "description": "Уборка помещений после отделочных работ.",
      "rate": 125,
      "minimum": 6000,
      "icon": "house"
    }
  ],
  "extras": [
    {
      "id": "windows",
      "name": "Мойка окна",
      "price": 700
    },
    {
      "id": "sofa",
      "name": "Чистка дивана",
      "price": 1900
    },
    {
      "id": "carpet",
      "name": "Чистка ковра",
      "price": 1200
    }
  ],
  "roomPrice": 250,
  "bathPrice": 450,
  "statuses": {
    "new": "Новая",
    "processing": "В обработке",
    "confirmed": "Подтверждена",
    "done": "Выполнена",
    "cancelled": "Отменена"
  },
  "transitions": {
    "new": [
      "processing",
      "confirmed",
      "cancelled"
    ],
    "processing": [
      "confirmed",
      "cancelled"
    ],
    "confirmed": [
      "done",
      "cancelled"
    ],
    "done": [],
    "cancelled": []
  },
  "bot": {
    "welcome": "Здравствуйте! Я помогу рассчитать уборку и оформить заявку.",
    "timezone": "Europe/Moscow"
  }
};
