import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middlewares/error.middleware.js';
import routes from './routes.js';

const app = express();

// Trust only our own proxy (Railway, or ngrok locally) for the real client IP; never every X-Forwarded-For entry.
app.set('trust proxy', env.TRUST_PROXY);

app.use(helmet());
// app.use(cors());
app.use(
  cors({
    origin: '*',
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type", "Accept", "Last-Event-ID", "ngrok-skip-browser-warning"],
    // Lets the browser read the file name of CSV downloads.
    exposedHeaders: ["Content-Disposition"],
  }),
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));

app.use('/api', routes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
