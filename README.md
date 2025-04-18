# Snake Game in Next.js

This project is a simple implementation of the classic Snake game using Next.js and TypeScript. The game is built as a single-page application and utilizes React components for rendering and state management.

## Getting Started

To run the Snake game locally, follow these steps:

1. **Clone the repository:**
   ```bash
   git clone https://github.com/yourusername/snake-nextjs.git
   cd snake-nextjs
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Run the development server:**
   ```bash
   npm run dev
   ```

4. **Open your browser:**
   Navigate to `http://localhost:3000` to see the Snake game in action.

## Game Controls

- Use the arrow keys to control the direction of the snake.
- The objective is to eat the food that appears on the board, which will make the snake grow longer.
- Avoid running into the walls or the snake's own body.

## Project Structure

- `pages/index.tsx`: Main entry point of the application, rendering the SnakeGame component.
- `pages/_app.tsx`: Customizes the default App component for global styles and providers.
- `components/SnakeGame.tsx`: Contains the logic and rendering for the Snake game.
- `styles/SnakeGame.module.css`: CSS styles specific to the SnakeGame component.
- `public/favicon.ico`: Favicon for the application.

## License

This project is open-source and available under the MIT License.