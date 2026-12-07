import { createUsersRouter } from './users.routes.js';
import { createUsersController } from './users.controller.js';
import GetCustomersUseCase from './application/use-cases/GetCustomersUseCase.js';
import CreateCustomerUseCase from './application/use-cases/CreateCustomerUseCase.js';
import GetCustomerDetailsUseCase from './application/use-cases/GetCustomerDetailsUseCase.js';
import UpdateCustomerUseCase from './application/use-cases/UpdateCustomerUseCase.js';
import GetCustomerOrdersUseCase from './application/use-cases/GetCustomerOrdersUseCase.js';

/**
 * UsersContainer - Dependency injection container for the registered users
 * (customers) admin module.
 *
 * Reuses the existing auth user repository (same `users` table) instead of
 * creating a new repository or table.
 *
 * Dependency flow:
 * UserRepository (existing)
 *   ↓
 * GetCustomersUseCase + CreateCustomerUseCase
 *   ↓
 * UsersController
 *   ↓
 * UsersRouter
 */
function createUsersContainer(dependencies = {}) {
    const userRepository = dependencies.userRepository;

    // Application layer (use cases)
    const getCustomersUseCase = new GetCustomersUseCase(userRepository);
    const createCustomerUseCase = new CreateCustomerUseCase(userRepository);
    const getCustomerDetailsUseCase = new GetCustomerDetailsUseCase(userRepository);
    const updateCustomerUseCase = new UpdateCustomerUseCase(userRepository);
    const getCustomerOrdersUseCase = new GetCustomerOrdersUseCase(userRepository);

    // Presentation layer
    const usersController = createUsersController({
        getCustomersUseCase,
        createCustomerUseCase,
        getCustomerDetailsUseCase,
        updateCustomerUseCase,
        getCustomerOrdersUseCase
    });

    const usersRouter = createUsersRouter(usersController);

    return Object.freeze({
        usersRouter,
        getCustomersUseCase,
        createCustomerUseCase,
        getCustomerDetailsUseCase,
        updateCustomerUseCase,
        getCustomerOrdersUseCase
    });
}

export { createUsersContainer };
