/*
 * საწყისი კატეგორიები (npm run seed:categories). მთავარი კატეგორია slug-ით მოიძებნება და თვითონ არ იქმნება.
 * [slug, ქართული, ინგლისური, ხატულა, ქვეკატეგორიები]; slug უცვლელი იდენტიფიკატორია, ხატულა — constants/categoryIcons.js-დან
 * (რეესტრში არარსებული cpu, hard-drive და flower უახლოესით შეიცვალა).
 */
module.exports = [
  ['electronics', 'ელექტრონიკა', 'Electronics', 'smartphone', [
    ['mobile-phones', 'მობილური ტელეფონები', 'Mobile Phones', 'smartphone', [
      ['smartphones', 'სმარტფონები', 'Smartphones', 'smartphone'],
      ['feature-phones', 'ღილაკიანი ტელეფონები', 'Feature Phones', 'smartphone'],
      ['protective-cases', 'დამცავი ქეისები', 'Protective Cases', 'box'],
      ['screen-protectors', 'ეკრანის დამცავები', 'Screen Protectors', 'tablet'],
    ]],
    ['audio-equipment', 'აუდიო ტექნიკა', 'Audio Equipment', 'headphones', [
      ['wireless-headphones', 'უსადენო ყურსასმენები', 'Wireless Headphones', 'headphones'],
      ['wired-headphones', 'სადენიანი ყურსასმენები', 'Wired Headphones', 'headphones'],
      ['speakers', 'დინამიკები', 'Speakers', 'headphones'],
      ['microphones', 'მიკროფონები', 'Microphones', 'headphones'],
    ]],
    ['charging-accessories', 'დამტენები და კაბელები', 'Charging Accessories', 'plug', [
      ['chargers', 'დამტენები', 'Chargers', 'plug'],
      ['usb-cables', 'USB კაბელები', 'USB Cables', 'plug'],
      ['power-banks', 'პორტატიული დამტენები', 'Power Banks', 'plug'],
      ['wireless-chargers', 'უსადენო დამტენები', 'Wireless Chargers', 'plug'],
    ]],
    ['smart-devices', 'სმარტ მოწყობილობები', 'Smart Devices', 'watch', [
      ['smartwatches', 'სმარტ საათები', 'Smartwatches', 'watch'],
      ['fitness-trackers', 'ფიტნეს სამაჯურები', 'Fitness Trackers', 'watch'],
      ['smart-home-devices', 'ჭკვიანი სახლის მოწყობილობები', 'Smart Home Devices', 'home'],
    ]],
    ['tablets', 'პლანშეტები', 'Tablets', 'tablet'],
  ]],
  ['apparel', 'სამოსი', 'Clothing', 'shirt', [
    ['mens-clothing', 'მამაკაცის სამოსი', "Men's Clothing", 'shirt', [
      ['mens-t-shirts', 'მაისურები', 'T-Shirts', 'shirt'],
      ['mens-shirts', 'პერანგები', 'Shirts', 'shirt'],
      ['mens-trousers', 'შარვლები', 'Trousers', 'shirt'],
      ['mens-jackets', 'ქურთუკები', 'Jackets', 'shirt'],
    ]],
    ['womens-clothing', 'ქალის სამოსი', "Women's Clothing", 'shirt', [
      ['womens-dresses', 'კაბები', 'Dresses', 'shirt'],
      ['womens-blouses', 'ბლუზები', 'Blouses', 'shirt'],
      ['womens-trousers', 'შარვლები', 'Trousers', 'shirt'],
      ['womens-coats', 'პალტოები', 'Coats', 'shirt'],
    ]],
    ['kids-clothing', 'ბავშვის სამოსი', "Kids' Clothing", 'shirt', [
      ['kids-t-shirts', 'მაისურები', 'T-Shirts', 'shirt'],
      ['kids-trousers', 'შარვლები', 'Trousers', 'shirt'],
      ['kids-outerwear', 'ზედა სამოსი', 'Outerwear', 'shirt'],
    ]],
  ]],
  ['computers', 'კომპიუტერები და ლეპტოპები', 'Computers and Laptops', 'laptop', [
    ['laptops', 'ლეპტოპები', 'Laptops', 'laptop', [
      ['office-laptops', 'საოფისე ლეპტოპები', 'Office Laptops', 'laptop'],
      ['gaming-laptops', 'სათამაშო ლეპტოპები', 'Gaming Laptops', 'gamepad'],
      ['ultrabooks', 'ულტრაბუქები', 'Ultrabooks', 'laptop'],
    ]],
    ['desktop-computers', 'პერსონალური კომპიუტერები', 'Desktop Computers', 'monitor', [
      ['office-desktops', 'საოფისე კომპიუტერები', 'Office Desktop PCs', 'monitor'],
      ['gaming-desktops', 'სათამაშო კომპიუტერები', 'Gaming Desktop PCs', 'gamepad'],
      ['mini-pcs', 'მინი კომპიუტერები', 'Mini PCs', 'box'],
    ]],
    ['computer-components', 'კომპიუტერის ნაწილები', 'Computer Components', 'box', [
      ['graphics-cards', 'ვიდეო ბარათები', 'Graphics Cards', 'gamepad'],
      ['processors', 'პროცესორები', 'Processors', 'box'],
      ['ram', 'ოპერატიული მეხსიერება', 'RAM', 'box'],
      ['motherboards', 'დედაპლატები', 'Motherboards', 'box'],
      ['storage-drives', 'SSD და HDD', 'Storage Drives', 'box'],
      ['power-supplies', 'კვების ბლოკები', 'Power Supplies', 'plug'],
    ]],
    ['peripherals', 'პერიფერიული მოწყობილობები', 'Peripherals', 'monitor', [
      ['monitors', 'მონიტორები', 'Monitors', 'monitor'],
      ['keyboards', 'კლავიატურები', 'Keyboards', 'laptop'],
      ['mice', 'მაუსები', 'Mice', 'gamepad'],
      ['webcams', 'ვებკამერები', 'Webcams', 'camera'],
    ]],
  ]],
  ['shoes', 'ფეხსაცმელი', 'Footwear', 'sneaker', [
    ['mens-footwear', 'მამაკაცის ფეხსაცმელი', "Men's Footwear", 'sneaker', [
      ['mens-casual-shoes', 'ყოველდღიური ფეხსაცმელი', 'Casual Shoes', 'sneaker'],
      ['mens-sneakers', 'სპორტული ფეხსაცმელი', 'Sneakers', 'sneaker'],
      ['mens-formal-shoes', 'კლასიკური ფეხსაცმელი', 'Formal Shoes', 'sneaker'],
    ]],
    ['womens-footwear', 'ქალის ფეხსაცმელი', "Women's Footwear", 'sneaker', [
      ['womens-casual-shoes', 'ყოველდღიური ფეხსაცმელი', 'Casual Shoes', 'sneaker'],
      ['womens-sneakers', 'სპორტული ფეხსაცმელი', 'Sneakers', 'sneaker'],
      ['womens-boots', 'ჩექმები', 'Boots', 'sneaker'],
      ['womens-heels-pumps', 'ქუსლიანი ფეხსაცმელი', 'Heels & Pumps', 'sneaker'],
    ]],
    ['kids-footwear', 'ბავშვის ფეხსაცმელი', "Kids' Footwear", 'sneaker', [
      ['kids-sneakers', 'სპორტული ფეხსაცმელი', 'Sneakers', 'sneaker'],
      ['kids-casual-shoes', 'ყოველდღიური ფეხსაცმელი', 'Casual Shoes', 'sneaker'],
    ]],
  ]],
  ['accessories', 'აქსესუარები და საათები', 'Accessories and Watches', 'watch', [
    ['watches', 'საათები', 'Watches', 'watch', [
      ['mens-watches', 'მამაკაცის საათები', "Men's Watches", 'watch'],
      ['womens-watches', 'ქალის საათები', "Women's Watches", 'watch'],
      ['classic-watches', 'კლასიკური საათები', 'Classic Watches', 'watch'],
    ]],
    ['bags', 'ჩანთები', 'Bags', 'box', [
      ['backpacks', 'ზურგჩანთები', 'Backpacks', 'box'],
      ['handbags', 'ხელჩანთები', 'Handbags', 'gift'],
      ['travel-bags', 'სამგზავრო ჩანთები', 'Travel Bags', 'box'],
    ]],
    ['fashion-accessories', 'აქსესუარები', 'Accessories', 'tag', [
      ['wallets', 'საფულეები', 'Wallets', 'tag'],
      ['sunglasses', 'სათვალეები', 'Sunglasses', 'sparkle'],
      ['belts', 'ქამრები', 'Belts', 'tag'],
    ]],
  ]],
  ['home-and-garden', 'სახლი და ბაღი', 'Home and Garden', 'home', [
    ['home-decor', 'სახლის დეკორი', 'Home Decor', 'home', [
      ['lighting', 'განათება', 'Lighting', 'sparkle'],
      ['wall-decor', 'კედლის დეკორი', 'Wall Decor', 'home'],
      ['decorative-accessories', 'დეკორატიული აქსესუარები', 'Decorative Accessories', 'gift'],
    ]],
    ['home-organization', 'სახლის ორგანიზება', 'Home Organization', 'box', [
      ['storage-solutions', 'სათავსოები', 'Storage Solutions', 'box'],
      ['organizers', 'ორგანიზატორები', 'Organizers', 'box'],
    ]],
    ['garden', 'ბაღი', 'Garden', 'home', [
      ['garden-tools', 'ბაღის ხელსაწყოები', 'Garden Tools', 'home'],
      ['plant-pots', 'ქოთნები', 'Plant Pots', 'home'],
      ['watering-accessories', 'მორწყვის აქსესუარები', 'Watering Accessories', 'home'],
      ['plants', 'მცენარეები', 'Plants', 'home'],
    ]],
    ['furniture', 'ავეჯი', 'Furniture', 'home', [
      ['sofas', 'დივნები', 'Sofas', 'home'],
      ['bedside-tables', 'საწოლის ტუმბოები', 'Bedside Tables', 'home'],
      ['office-chairs', 'საოფისე სკამები', 'Office Chairs', 'home'],
    ]],
  ]],
  ['kitchen', 'სამზარეულო', 'Kitchen', 'utensils', [
    ['kitchen-appliances', 'სამზარეულოს ტექნიკა', 'Kitchen Appliances', 'plug', [
      ['electric-kettles', 'ელექტრო ჩაიდნები', 'Electric Kettles', 'plug'],
      ['coffee-machines', 'ყავის აპარატები', 'Coffee Machines', 'plug'],
      ['blenders', 'ბლენდერები', 'Blenders', 'plug'],
      ['toasters', 'ტოსტერები', 'Toasters', 'plug'],
      ['microwaves', 'მიკროტალღური ღუმელები', 'Microwaves', 'plug'],
      ['cooktops', 'ქურები', 'Cooktops', 'plug'],
    ]],
    ['tableware', 'ჭურჭელი', 'Tableware', 'utensils', [
      ['plates', 'თეფშები', 'Plates', 'utensils'],
      ['glasses', 'ჭიქები', 'Glasses', 'utensils'],
      ['cups', 'ფინჯნები', 'Cups', 'utensils'],
    ]],
    ['kitchen-accessories', 'სამზარეულოს აქსესუარები', 'Kitchen Accessories', 'utensils', [
      ['kitchen-knives', 'დანები', 'Kitchen Knives', 'utensils'],
      ['cutting-boards', 'საჭრელი დაფები', 'Cutting Boards', 'utensils'],
      ['food-containers', 'საკვების კონტეინერები', 'Food Containers', 'box'],
    ]],
    ['cookware', 'საჭმლის მოსამზადებელი ჭურჭელი', 'Cookware', 'utensils', [
      ['pots', 'ქვაბები', 'Pots', 'utensils'],
      ['pans', 'ტაფები', 'Pans', 'utensils'],
    ]],
  ]],
  ['beauty', 'სილამაზე და მოვლა', 'Beauty and Personal Care', 'sparkle', [
    ['skincare', 'სახის მოვლა', 'Skincare', 'sparkle', [
      ['face-creams', 'სახის კრემები', 'Face Creams', 'sparkle'],
      ['cleansers', 'გამწმენდი საშუალებები', 'Cleansers', 'sparkle'],
      ['serums', 'შრატები', 'Serums', 'sparkle'],
    ]],
    ['hair-care', 'თმის მოვლა', 'Hair Care', 'sparkle', [
      ['shampoos', 'შამპუნები', 'Shampoos', 'sparkle'],
      ['hair-dryers', 'თმის საშრობები', 'Hair Dryers', 'plug'],
      ['hair-styling-tools', 'თმის მოსავლელი მოწყობილობები', 'Hair Styling Tools', 'plug'],
    ]],
    ['personal-care', 'პირადი მოვლა', 'Personal Care', 'sparkle', [
      ['electric-shavers', 'ელექტრო საპარსები', 'Electric Shavers', 'plug'],
      ['trimmers', 'ტრიმერები', 'Trimmers', 'plug'],
      ['electric-toothbrushes', 'ელექტრო კბილის ჯაგრისები', 'Electric Toothbrushes', 'plug'],
      ['body-care', 'სხეულის მოვლა', 'Body Care', 'sparkle'],
    ]],
    ['fragrances', 'სუნამოები', 'Fragrances', 'sparkle'],
    ['makeup', 'მაკიაჟი', 'Makeup', 'sparkle'],
  ]],
  ['sports', 'სპორტი და დასვენება', 'Sports and Recreation', 'dumbbell', [
    ['fitness', 'ფიტნესი', 'Fitness', 'dumbbell', [
      ['dumbbells', 'ჰანტელები', 'Dumbbells', 'dumbbell'],
      ['resistance-bands', 'სავარჯიშო რეზინები', 'Resistance Bands', 'dumbbell'],
      ['exercise-mats', 'სავარჯიშო ხალიჩები', 'Exercise Mats', 'dumbbell'],
    ]],
    ['outdoor-activities', 'გარე აქტივობები', 'Outdoor Activities', 'home', [
      ['tents', 'კარვები', 'Tents', 'home'],
      ['sleeping-bags', 'საძილე ტომრები', 'Sleeping Bags', 'box'],
      ['travel-accessories', 'სამოგზაურო აქსესუარები', 'Travel Accessories', 'box'],
    ]],
    ['sports-accessories', 'სპორტული აქსესუარები', 'Sports Accessories', 'dumbbell', [
      ['water-bottles', 'წყლის ბოთლები', 'Water Bottles', 'dumbbell'],
      ['sports-bags', 'სპორტული ჩანთები', 'Sports Bags', 'box'],
      ['protective-equipment', 'დამცავი აღჭურვილობა', 'Protective Equipment', 'dumbbell'],
    ]],
    ['team-sports', 'გუნდური სპორტი', 'Team Sports', 'dumbbell'],
    ['racket-sports', 'ჩოგნის სპორტი', 'Racket Sports', 'dumbbell'],
    ['golf', 'გოლფი', 'Golf', 'dumbbell'],
  ]],
];
