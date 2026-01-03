# My Rental Marketplace - HTML/CSS/Bootstrap Frontend

A clean, responsive frontend built with pure HTML, CSS, Bootstrap 5, and JavaScript.

## Features

- ✅ Pure HTML/CSS/Bootstrap (No React)
- ✅ Fully Responsive Design
- ✅ Mobile-First Approach
- ✅ Separate CSS files for each component
- ✅ Component-based structure
- ✅ Airbnb-inspired design
- ✅ Dribbble-style animations

## Project Structure

```
frontend-html/
├── index.html              # Main homepage
├── components/             # Reusable components
│   ├── header.html
│   └── footer.html
├── css/                    # Stylesheets
│   ├── main.css           # Global styles
│   ├── header.css         # Header styles
│   ├── footer.css         # Footer styles
│   ├── home.css           # Home page styles
│   └── responsive.css     # Media queries
├── js/                     # JavaScript files
│   ├── main.js            # Main functionality
│   ├── header.js          # Header interactions
│   └── home.js            # Home page logic
└── README.md
```

## How to Run

### Option 1: Simple HTTP Server (Python)
```bash
cd frontend-html
python -m http.server 8000
```
Then open: `http://localhost:8000`

### Option 2: Live Server (VS Code)
1. Install "Live Server" extension in VS Code
2. Right-click on `index.html`
3. Select "Open with Live Server"

### Option 3: Node.js HTTP Server
```bash
cd frontend-html
npx http-server -p 8000
```

## Pages Included

1. **index.html** - Homepage with hero, categories, and featured listings
2. **components/header.html** - Sticky header with search bar
3. **components/footer.html** - Footer with links

## Responsive Breakpoints

- **Mobile**: < 576px
- **Tablet**: 576px - 767px
- **Small Laptop**: 768px - 991px
- **Desktop**: 992px - 1199px
- **Large Desktop**: ≥ 1200px

## Customization

### Colors
Edit CSS variables in `css/main.css`:
```css
:root {
    --primary-color: #ff385c;
    --primary-hover: #e61e4d;
    /* ... */
}
```

### Content
- Categories: Edit `js/home.js` → `categories` array
- Listings: Edit `js/home.js` → `featuredListings` array

## Browser Support

- Chrome (latest)
- Firefox (latest)
- Safari (latest)
- Edge (latest)

## Next Steps

1. Create additional pages (search.html, listing-detail.html, etc.)
2. Add more interactive features
3. Connect to backend API
4. Add form validation
5. Implement search functionality

## Notes

- All components are loaded dynamically via JavaScript
- Uses Bootstrap 5.3.2 from CDN
- Bootstrap Icons for icons
- Google Fonts (Inter) for typography

