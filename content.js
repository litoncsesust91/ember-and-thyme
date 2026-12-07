// Default content for a fresh installation and the offline HTML preview.
const restaurantContent = {
  copy: {
    heroLabel: "A neighborhood kitchen",
    heroHeading: "Good food.",
    heroAccent: "Better company.",
    heroDescription: "Seasonal plates, a wood-fired kitchen, and always room for one more.",
    heroLocation: "Williamsburg, Brooklyn",
    featuredHeading: "New on the menu",
    featuredDescription: "Meet the latest additions, made with what’s good right now.",
    menuLabel: "The dinner menu",
    menuHeading: "At the table",
    menuDescription: "Start with something to share and see where the night takes you.",
    menuNote: "Have an allergy or dietary restriction? Just let us know.",
    reservationHeading: "Come on in",
    reservationDescription: "Pull up a chair for a quick bite or settle in for the whole evening.",
    diningCaption: "The dining room",
    visitHeading: "See you soon",
    visitDescription: "Find us on Wythe Avenue in Williamsburg, Brooklyn.",
    footerDescription: "A neighborhood kitchen for good food and long evenings in Brooklyn.",
    footerBooking: "Tuesday–Sunday in Williamsburg.",
  },
  contact: {
    street: "82 Wythe Avenue",
    city: "Brooklyn, NY 11249",
    phone: "(718) 555-0142",
    email: "hello@emberandthyme.example",
  },
  images: {
    // Adam Bartoszewicz: https://unsplash.com/photos/U9hAM8uNMAE
    hero: { src: "assets/table-wide.webp", alt: "" },
    // Alena Torgonskaya: https://unsplash.com/photos/wO5DwEoyKjI
    diningRoom: { src: "assets/dining-room.webp", alt: "A candlelit dining room with a table set for dinner" },
  },
  categories: [
    { id: "starters", name: "Small Plates" },
    { id: "mains", name: "Mains" },
    { id: "desserts", name: "Desserts" },
    { id: "drinks", name: "Drinks" },
  ],
  dishes: [
    // Felix Ramirez: https://unsplash.com/photos/Yw6fO5vewuw
    ["burrata", "starters", "Burrata & Blistered Tomatoes", 16, "Sweet cherry tomatoes, basil oil, and grilled sourdough.", "Burrata with red cherry tomatoes and basil on a dark plate"],
    ["olives", "starters", "Warm Olives", 9, "Castelvetrano olives, orange peel, rosemary"],
    ["carrots", "starters", "Wood-Fired Carrots", 14, "Whipped tahini, hot honey, toasted pepitas"],
    ["potatoes", "starters", "Crispy Potatoes", 12, "Smoked paprika, garlic aioli, fresh chives"],
    // Tim Toomey: https://unsplash.com/photos/pe9dvM1rQkM
    ["steak", "mains", "Wood-Fired Steak Frites", 36, "Hanger steak, crispy fries, and a generous spoonful of herb butter.", "Sliced grilled steak with golden fries and fresh herbs"],
    ["pappardelle", "mains", "Wild Mushroom Pappardelle", 27, "Hand-cut pasta, roasted mushrooms, pecorino"],
    ["chicken", "mains", "Ember-Roasted Half Chicken", 29, "Lemon, pan jus, seasonal greens"],
    ["trout", "mains", "Seared Atlantic Trout", 31, "White beans, charred broccolini, lemon butter"],
    // Mink Mingle: https://unsplash.com/photos/LGNxQzYmeUk
    ["cheesecake", "desserts", "Blueberry Cheesecake", 12, "Vanilla cheesecake, a buttery crumb, and warm blueberry compote.", "A slice of cheesecake topped with blueberries"],
    ["mousse", "desserts", "Dark Chocolate Mousse", 12, "Crème fraîche, olive oil, flaky sea salt"],
    ["cake", "desserts", "Olive Oil Cake", 11, "Candied citrus, mascarpone"],
    ["sorbet", "desserts", "Seasonal Sorbet", 8, "Ask what we’re scooping tonight"],
    ["old-fashioned", "drinks", "Smoked Maple Old Fashioned", 16, "Rye, maple, aromatic bitters"],
    ["tonic", "drinks", "Thyme & Tonic", 15, "Gin, lemon, thyme, tonic"],
    ["wine", "drinks", "House Red or White", 13, "A rotating pour by the glass"],
    ["fizz", "drinks", "Ginger & Pear Fizz", 10, "Pear, ginger, lime, soda · zero-proof"],
  ].map(([id, categoryId, name, price, description, alt]) => ({
    id, categoryId, name, price, description,
    featured: Boolean(alt),
    publishDate: "",
    image: alt ? { src: `assets/${id}.webp`, alt } : { src: "", alt: "" },
  })),
};

if (typeof module !== "undefined") module.exports = restaurantContent;
